const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const express = require('express');
const User = require('../src/modules/users/model.js');
const email = require('../src/modules/auth/email.js');
const recovery = require('../src/modules/auth/recovery.js');
const auth = require('../src/modules/auth/controller.js');
const { protect } = require('../src/modules/auth/middleware.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } });
const next = error => { throw error; };
const token = 'a'.repeat(64);
const user = { _id: '0123456789abcdef01234567', email: 'student@example.com', role: 'student', studentSince: new Date(0), name: 'Student', emailVerificationRequired: true, authVersion: 0 };
afterEach(() => mock.restoreAll());
function config(t) {
    for (const [key, value] of Object.entries({ SMTP_HOST: 'smtp.example', SMTP_FROM: 'center@example.com', APP_URL: 'https://guitar.example' })) {
        const previous = process.env[key]; process.env[key] = value;
        t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; });
    }
}

test('registration requires verification and never returns an access token', async () => {
    mock.method(User, 'findOne', async () => null);
    mock.method(User.prototype, 'save', async function () { assert.equal(this.emailVerificationRequired, true); });
    mock.method(email, 'issue', async (account, purpose) => { assert.equal(purpose, 'verification'); return true; });
    const res = response(); await auth.register({ body: { name: 'Student', email: user.email, password: 'secret123' } }, res, next);
    assert.equal(res.code, 201); assert.equal(res.data.requiresEmailVerification, true); assert.equal(res.data.emailSent, true); assert.equal(res.data.token, undefined);
});

test('unverified new accounts cannot log in but existing accounts remain compatible', async t => {
    process.env.JWT_SECRET = 'test-only-secret'; t.after(() => delete process.env.JWT_SECRET);
    const account = { ...user, password: 'hashed' };
    mock.method(User, 'findOne', () => ({ select: async () => account }));
    mock.method(bcrypt, 'compare', async () => true);
    let res = response(); await auth.login({ body: { email: user.email, password: 'secret123' } }, res, next);
    assert.equal(res.code, 403); assert.equal(res.data.code, 'EMAIL_NOT_VERIFIED'); assert.equal(res.data.token, undefined);
    account.emailVerifiedAt = new Date(); account.authVersion = 2;
    res = response(); await auth.login({ body: { email: user.email, password: 'secret123' } }, res, next);
    assert.equal(jwt.verify(res.data.token, process.env.JWT_SECRET).version, 2);
    delete account.emailVerifiedAt; delete account.emailVerificationRequired;
    res = response(); await auth.login({ body: { email: user.email, password: 'secret123' } }, res, next); assert.ok(res.data.token);
});

for (const purpose of ['verification', 'reset']) test(`${purpose} emails store only a hash and use an expiring fragment link`, async t => {
    config(t); let stored, sent;
    mock.method(User, 'findOneAndUpdate', async (filter, update) => { stored = update.$set; assert.ok(filter.$or); return user; });
    mock.method(require('nodemailer'), 'createTransport', () => ({ sendMail: async mail => { sent = mail; } }));
    assert.equal(await email.issue(user, purpose), true);
    const link = new URL(sent.text.match(/https:\/\/\S+/)[0]); const raw = new URLSearchParams(link.hash.slice(1)).get('token');
    assert.equal(raw.length, 64); assert.equal(stored[`${purpose}TokenHash`], email.hash(raw)); assert.notEqual(stored[`${purpose}TokenHash`], raw);
    assert.equal(link.search, ''); assert.equal(link.origin, 'https://guitar.example');
    const ttl = stored[`${purpose}ExpiresAt`].getTime() - Date.now(); assert.ok(ttl > (purpose === 'reset' ? 29 : 1439) * 60000);
});

test('SMTP failure releases its own token and allows retry; cooldown sends no mail', async t => {
    config(t);
    mock.method(User, 'findOneAndUpdate', async () => user);
    const cleanup = mock.method(User, 'updateOne', async (filter, update) => { assert.ok(filter.resetTokenHash); assert.equal(update.$unset.resetSentAt, 1); });
    const send = mock.method(require('nodemailer'), 'createTransport', () => ({ sendMail: async () => { throw new Error('SMTP down'); } }));
    await assert.rejects(email.issue(user, 'reset'), error => error.code === 'EMAIL_SMTP_ERROR'); assert.equal(cleanup.mock.callCount(), 1);
    mock.method(User, 'findOneAndUpdate', async () => null);
    assert.equal(await email.issue(user, 'reset'), false); assert.equal(send.mock.callCount(), 1);
});

test('verification consumes an unexpired token atomically and rejects reuse', async () => {
    let consumed = false;
    mock.method(User, 'findOneAndUpdate', async (filter, update) => {
        assert.equal(filter.verificationTokenHash, email.hash(token)); assert.ok(filter.verificationExpiresAt.$gt instanceof Date);
        assert.equal(update.$unset.verificationTokenHash, 1); assert.ok(update.$set.emailVerifiedAt instanceof Date);
        if (consumed) return null; consumed = true; return user;
    });
    for (const expected of [200, 400]) { const res = response(); await recovery.verifyEmail({ body: { token } }, res, next); assert.equal(res.code, expected); }
});

test('reset hashes the password, revokes sessions and rejects token replay', async () => {
    let used = false;
    mock.method(User, 'findOneAndUpdate', async (filter, update) => {
        assert.equal(filter.resetTokenHash, email.hash(token)); assert.ok(filter.resetExpiresAt.$gt instanceof Date);
        assert.ok(await bcrypt.compare('newSecret123', update.$set.password)); assert.equal(update.$inc.authVersion, 1); assert.equal(update.$unset.resetTokenHash, 1);
        if (used) return null; used = true; return user;
    });
    for (const expected of [200, 400]) { const res = response(); await recovery.resetPassword({ body: { token, password: 'newSecret123' } }, res, next); assert.equal(res.code, expected); }
});

test('protect rejects revoked sessions and unverified accounts', async () => {
    let version = 0; const account = { ...user, emailVerifiedAt: new Date(), authVersion: 1 };
    mock.method(jwt, 'verify', () => ({ id: user._id, version }));
    mock.method(User, 'findById', () => ({ select: async () => account }));
    const req = { headers: { authorization: 'Bearer test' } };
    let res = response(); await protect(req, res, () => assert.fail('old session')); assert.equal(res.code, 401);
    version = 1; delete account.emailVerifiedAt;
    res = response(); await protect(req, res, () => assert.fail('unverified')); assert.equal(res.code, 403);
});

test('forgot-password responses do not reveal whether an email exists or SMTP failed', async () => {
    let account = null;
    mock.method(User, 'findOne', async () => account);
    mock.method(email, 'issue', async () => { throw new Error('SMTP down'); }); mock.method(console, 'error', () => {});
    const first = response(); await recovery.forgotPassword({ body: { email: user.email } }, first, next);
    account = user; const second = response(); await recovery.forgotPassword({ body: { email: user.email } }, second, next);
    assert.deepEqual(first.data, second.data); assert.equal(first.code, second.code);
});

test('HTTP recovery endpoints validate emails, token shape and password strength', async t => {
    const app = express(); app.use(express.json()); app.use('/api/auth', require('../src/modules/auth/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => server.close(resolve)));
    for (const [route, body] of [['forgot-password', { email: 'bad' }], ['resend-verification', { email: [] }],
        ['verify-email', { token: 'short' }], ['reset-password', { token, password: '12345678' }], ['reset-password', { token, password: 'abc' }]]) {
        const result = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        assert.equal(result.status, 400, route);
    }
});
