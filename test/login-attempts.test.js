const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const User = require('../src/modules/users/model.js');
const auth = require('../src/modules/auth/controller.js');
afterEach(() => mock.restoreAll());

test('login identifies a missing account and an incorrect password without issuing tokens', async () => {
    const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; } });
    mock.method(User, 'findOne', () => ({ select: async () => null }));
    let res = response(); await auth.login({ body: { email: 'missing@example.test', password: 'wrong123' } }, res, error => { throw error; });
    assert.equal(res.code, 401); assert.equal(res.data.code, 'ACCOUNT_NOT_FOUND'); assert.equal(res.data.message, 'Tài khoản không tồn tại.');
    mock.method(User, 'findOne', () => ({ select: async () => ({ password: 'fixture' }) }));
    mock.method(require('../src/modules/auth/passwords.js'), 'verify', async () => ({ valid: false }));
    res = response(); await auth.login({ body: { email: 'buyer@example.test', password: 'wrong123' } }, res, error => { throw error; });
    assert.equal(res.code, 401); assert.equal(res.data.code, 'INVALID_PASSWORD'); assert.equal(res.data.token, undefined);
});

async function serve(t, handler, now) {
    const create = require('../src/middlewares/rateLimiter.js').createLoginLimiter;
    assert.equal(typeof create, 'function');
    const app = express(); app.use(express.json()); app.post('/login', create({ now }), handler);
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
    return body => fetch(`http://127.0.0.1:${server.address().port}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
}

test('five credential failures lock all account attempts from that client for five minutes starting at the fifth failure', async t => {
    let now = 1000, calls = 0;
    const request = await serve(t, (_req, res) => { calls++; res.status(401).json({ code: 'INVALID_PASSWORD', message: 'Mật khẩu không đúng.' }); }, () => now);
    for (let attempt = 1; attempt <= 5; attempt++) {
        const res = await request({ email: `account-${attempt}@example.test` }); assert.equal(res.status, 401);
        const data = await res.json(); assert.equal(data.attemptsRemaining, 5 - attempt);
        if (attempt < 5) now += 10000; else assert.equal(data.retryAfterSeconds, 300);
    }
    now += 299000;
    let res = await request(); assert.equal(res.status, 429); assert.equal(res.headers.get('Retry-After'), '1'); assert.equal(calls, 5);
    now += 1000; res = await request(); assert.equal(res.status, 401); assert.equal((await res.json()).attemptsRemaining, 4); assert.equal(calls, 6);
});

test('successful login resets failed attempts; validation, unverified email and server errors do not consume attempts', async t => {
    const request = await serve(t, (req, res) => req.body.status === 401 ? res.status(401).json({ code: 'ACCOUNT_NOT_FOUND' })
        : res.status(req.body.status || 200).json({ code: req.body.status === 403 ? 'EMAIL_NOT_VERIFIED' : undefined }), () => 1000);
    for (let i = 0; i < 4; i++) assert.equal((await request({ status: 401 })).status, 401);
    for (const status of [400, 500, 403, 200]) assert.equal((await request({ status })).status, status);
    const res = await request({ status: 401 }); assert.equal((await res.json()).attemptsRemaining, 4);
});

test('concurrent login requests cannot bypass the five-attempt limit', async t => {
    const releases = [];
    const request = await serve(t, (_req, res) => { releases.push(() => res.status(401).json({ code: 'INVALID_PASSWORD' })); }, () => 1000);
    const pending = Array.from({ length: 5 }, () => request());
    for (let i = 0; releases.length < 5 && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(releases.length, 5);
    const blocked = await request(); assert.equal(blocked.status, 429); assert.equal((await blocked.json()).code, 'LOGIN_REQUEST_IN_PROGRESS');
    releases.forEach(release => release());
    for (const response of await Promise.all(pending)) assert.equal(response.status, 401);
    assert.equal((await request()).status, 429);
});
