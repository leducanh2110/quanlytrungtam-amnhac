const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const mailer = require('../src/shared/mail/transport.js');
const nodemailer = require('nodemailer');
const original = { ...process.env };
let requests, logs;
beforeEach(() => {
    Object.assign(process.env, { NODE_ENV: 'production', EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'fake-api-key-never-log',
        BREVO_SENDER_EMAIL: 'verified@example.test', BREVO_SENDER_NAME: 'DAT Music Center', APP_URL: 'https://center.example.test',
        SMTP_HOST: '', SMTP_FROM: '', SMTP_USER: '', SMTP_PASS: '' });
    requests = []; logs = [];
    mock.method(console, 'error', (...args) => logs.push(args));
    mock.method(global, 'fetch', async (url, options) => {
        requests.push({ url, options, body: JSON.parse(options.body) });
        return new Response(JSON.stringify({ messageId: '<fake-message@example.test>' }), { status: 201 });
    });
    mock.method(nodemailer, 'createTransport', () => assert.fail('Brevo must never fall back to SMTP'));
});
afterEach(() => { mock.restoreAll(); process.env = { ...original }; });
const message = () => ({ from: 'old-smtp@example.test', to: 'student@example.test', subject: 'Xác thực tài khoản',
    text: 'Giữ nguyên https://center.example.test/verify-email#token=private-token', html: '<p>Nội dung gốc</p>' });

test('Brevo payment retries carry a UUID idempotency key; only its documented duplicate is accepted', async () => {
    const key = require('node:crypto').randomUUID();
    await mailer.send({ ...message(), idempotencyKey: key });
    assert.equal(requests[0].body.headers.idempotencyKey, key);
    mock.method(global, 'fetch', async () => Response.json({ code: 'duplicate_parameter', message: 'Email for idempotency key already processed' }, { status: 400 }));
    assert.deepEqual(await mailer.send({ ...message(), idempotencyKey: key }), { deduplicated: true });
    mock.method(global, 'fetch', async () => Response.json({ code: 'duplicate_parameter', message: 'Different duplicated recipient' }, { status: 400 }));
    await assert.rejects(mailer.send({ ...message(), idempotencyKey: key }), error => error.code === 'EMAIL_BREVO_REJECTED');
});

test('Brevo sends one HTTPS request and preserves subject, text, HTML and links without SMTP config', async () => {
    const mail = message();
    const result = await mailer.send(mail);
    assert.equal(result.messageId, '<fake-message@example.test>'); assert.equal(requests.length, 1);
    const { url, options, body } = requests[0];
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email'); assert.equal(options.method, 'POST');
    assert.equal(options.headers['api-key'], process.env.BREVO_API_KEY); assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.deepEqual(body.sender, { email: 'verified@example.test', name: 'DAT Music Center' });
    assert.deepEqual(body.to, [{ email: mail.to }]);
    assert.equal(body.subject, mail.subject); assert.equal(body.textContent, mail.text); assert.equal(body.htmlContent, mail.html);
    assert.equal(logs.length, 0); assert.deepEqual(mail, message());
});

test('production defaults to Brevo and development defaults to SMTP; provider selection is explicit', async () => {
    delete process.env.EMAIL_PROVIDER; delete process.env.BREVO_SENDER_NAME;
    await mailer.send(message()); assert.equal(requests[0].body.sender.name, 'DAT Music Center');
    process.env.NODE_ENV = 'development';
    Object.assign(process.env, { SMTP_HOST: 'smtp.example.test', SMTP_FROM: 'local@example.test', SMTP_USER: 'local', SMTP_PASS: 'fake-pass' });
    let settings, delivered, closed = false;
    mock.method(nodemailer, 'createTransport', options => { settings = options; return { sendMail: async mail => { delivered = mail; return { messageId: 'smtp-id' }; }, close: () => { closed = true; } }; });
    assert.equal((await mailer.send(message())).messageId, 'smtp-id');
    assert.equal(settings.port, 587); assert.equal(settings.secure, false); assert.equal(settings.host, 'smtp.example.test');
    assert.equal(delivered.text, message().text); assert.equal(closed, true); assert.equal(requests.length, 1);
});

test('missing Brevo settings fail before any network request and do not use SMTP', async () => {
    delete process.env.BREVO_API_KEY; delete process.env.BREVO_SENDER_EMAIL;
    await assert.rejects(mailer.send(message()), error => error.code === 'CONFIG_MISSING'
        && error.configNames.includes('BREVO_API_KEY') && error.configNames.includes('BREVO_SENDER_EMAIL'));
    assert.equal(requests.length, 0);
});

test('invalid provider is rejected without reflecting arbitrary environment values', async () => {
    process.env.EMAIL_PROVIDER = 'private-provider-value';
    await assert.rejects(mailer.send(message()), error => error.code === 'CONFIG_INVALID'
        && !JSON.stringify(error).includes('private-provider-value'));
    assert.equal(requests.length, 0); assert.ok(!JSON.stringify(logs).includes('private-provider-value'));
});

for (const [status, code, retryable] of [[400, 'EMAIL_BREVO_REJECTED', false], [401, 'EMAIL_BREVO_AUTH', false],
    [403, 'EMAIL_BREVO_AUTH', false], [429, 'EMAIL_BREVO_RATE_LIMIT', true], [503, 'EMAIL_BREVO_UNAVAILABLE', true]]) {
    test(`Brevo ${status} exposes only a safe error, preserves status and never falls back`, async () => {
        mock.method(global, 'fetch', async () => new Response(JSON.stringify({ message: 'private-token fake-api-key-never-log student@example.test' }), { status }));
        let failure;
        await assert.rejects(mailer.send(message()), error => { failure = error; return error.code === code && error.providerStatus === status && error.retryable === retryable; });
        const output = JSON.stringify(logs) + JSON.stringify(failure) + failure.stack;
        for (const secret of ['fake-api-key-never-log', 'private-token', 'student@example.test']) assert.ok(!output.includes(secret));
    });
}

for (const name of ['TimeoutError', 'TypeError']) test(`Brevo ${name} is sanitized without automatic resend`, async () => {
    let count = 0;
    mock.method(global, 'fetch', async () => { count++; throw Object.assign(new Error('fake-api-key-never-log private-token'), { name }); });
    await assert.rejects(mailer.send(message()), error => error.code === (name === 'TimeoutError' ? 'EMAIL_BREVO_TIMEOUT' : 'EMAIL_BREVO_NETWORK') && !error.cause);
    assert.equal(count, 1); assert.ok(!JSON.stringify(logs).includes('private-token'));
});

test('a malformed accepted response is not mistaken for confirmed sending', async () => {
    mock.method(global, 'fetch', async () => new Response('not-json private-token', { status: 201 }));
    await assert.rejects(mailer.send(message()), error => error.code === 'EMAIL_BREVO_RESPONSE');
    assert.ok(!JSON.stringify(logs).includes('private-token'));
});

test('one API message contains all buffer and local-file attachments with identical bytes', async t => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'dat-brevo-test-'));
    t.after(() => fs.rm(folder, { recursive: true, force: true }));
    const file = path.join(folder, 'sheet.pdf'); await fs.writeFile(file, '%PDF-fake-sheet');
    await mailer.send({ ...message(), attachments: [{ filename: 'Tab-1.pdf', content: Buffer.from('%PDF-fake-tab') }, { filename: 'Tab-2.pdf', path: file }] });
    assert.equal(requests.length, 1); const attachments = requests[0].body.attachment;
    assert.deepEqual(attachments.map(item => item.name), ['Tab-1.pdf', 'Tab-2.pdf']);
    assert.equal(Buffer.from(attachments[0].content, 'base64').toString(), '%PDF-fake-tab');
    assert.equal(Buffer.from(attachments[1].content, 'base64').toString(), '%PDF-fake-sheet');
    assert.ok(!JSON.stringify(requests[0].body).includes(folder));
});

test('unsafe or oversized attachment sources fail before a network send without exposing paths', async () => {
    for (const attachment of [{ filename: 'secret.pdf', path: 'https://private.example/token' }, { filename: 'big.pdf', content: Buffer.alloc(10 * 1024 * 1024 + 1) }]) {
        await assert.rejects(mailer.send({ ...message(), attachments: [attachment] }), error => error.code === 'EMAIL_ATTACHMENT_INVALID');
    }
    assert.equal(requests.length, 0); assert.ok(!JSON.stringify(logs).includes('private.example'));
});

test('Guitar Pro attachments are ZIP wrapped without losing bytes, names or delivery links', async () => {
    const bytes = Buffer.from('fake-guitar-pro-original-bytes');
    await mailer.send({ ...message(), attachments: [{ filename: 'Guitar-fingerstyle.gp5', content: bytes }] });
    const body = requests[0].body;
    assert.equal(body.attachment[0].name, 'Guitar-fingerstyle.gp5.zip');
    const unpacked = require('fflate').unzipSync(Buffer.from(body.attachment[0].content, 'base64'));
    assert.deepEqual(Buffer.from(unpacked['Guitar-fingerstyle.gp5']), bytes);
    assert.equal(body.textContent, message().text);
});

test('SMTP errors are sanitized and the local connection is closed even on failure', async () => {
    process.env.EMAIL_PROVIDER = 'smtp'; process.env.SMTP_HOST = 'smtp.example.test'; process.env.SMTP_FROM = 'local@example.test';
    let closed = false;
    mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => { throw new Error('fake-pass private-token student@example.test'); }, close: () => { closed = true; } }));
    let failure;
    await assert.rejects(mailer.send(message()), error => { failure = error; return error.code === 'EMAIL_SMTP_ERROR'; });
    assert.equal(closed, true); assert.equal(requests.length, 0);
    for (const secret of ['fake-pass', 'private-token', 'student@example.test']) assert.ok(!(JSON.stringify(logs) + failure.stack).includes(secret));
});
