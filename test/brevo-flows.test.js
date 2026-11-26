const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/modules/users/model.js');
const Course = require('../src/modules/courses/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const Fee = require('../src/modules/tuition/model.js');
const authEmail = require('../src/modules/auth/email.js');
const payments = require('../src/modules/payments/service.js');
const tuition = require('../src/modules/tuition/service.js');
const purchases = require('../src/modules/tabs/purchases.js');
const original = { ...process.env };
const ids = { buyer: '111111111111111111111111', order: '222222222222222222222222', course: '333333333333333333333333',
    enrollment: '444444444444444444444444', fee: '555555555555555555555555', product: '666666666666666666666666' };
const account = { _id: ids.buyer, name: 'Student', email: 'student@example.test' };
const query = value => ({ select() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });
let sent, logs;
beforeEach(() => {
    Object.assign(process.env, { NODE_ENV: 'production', EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'fake-brevo-only',
        BREVO_SENDER_EMAIL: 'verified@example.test', BREVO_SENDER_NAME: 'DAT Music Center', APP_URL: 'https://center.example.test',
        SMTP_HOST: '', SMTP_FROM: '', SMTP_USER: '', SMTP_PASS: '', SEPAY_ACCOUNT_NUMBER: '123456', SEPAY_BANK: 'TestBank', SEPAY_WEBHOOK_API_KEY: 'fake-sepay-only' });
    sent = []; logs = [];
    mock.method(global, 'fetch', async (url, options) => {
        assert.equal(url, 'https://api.brevo.com/v3/smtp/email'); sent.push(JSON.parse(options.body));
        return new Response(JSON.stringify({ messageId: '<fake-mail@example.test>' }), { status: 201 });
    });
    mock.method(require('nodemailer'), 'createTransport', () => assert.fail('No SMTP or fallback in Brevo flows'));
    mock.method(console, 'error', (...args) => logs.push(args));
});
beforeEach(() => mock.method(User, 'updateOne', async () => ({})));
afterEach(() => { mock.restoreAll(); process.env = { ...original }; });

test('payment email readiness uses Brevo credentials and never requires SMTP', () => {
    assert.equal(payments.paymentConfig().bank, 'TestBank');
    delete process.env.BREVO_API_KEY;
    assert.throws(payments.paymentConfig, error => error.status === 503 && error.message.includes('BREVO_API_KEY')
        && !error.message.includes('SMTP') && !error.message.includes('fake-sepay-only'));
});

for (const purpose of ['verification', 'reset']) test(`${purpose} mail uses Brevo with the original fragment token, hash and expiry`, async () => {
    let stored;
    mock.method(User, 'findOneAndUpdate', async (_, update) => { stored = update.$set; return account; });
    assert.equal(await authEmail.issue(account, purpose), true); assert.equal(sent.length, 1);
    const text = sent[0].textContent;
    const link = new URL(text.match(/https:\/\/\S+/)[0]);
    assert.equal(link.origin, 'https://center.example.test'); assert.equal(link.search, '');
    assert.equal(link.pathname, purpose === 'reset' ? '/reset-password' : '/verify-email');
    const raw = new URLSearchParams(link.hash.slice(1)).get('token');
    assert.match(raw, /^[a-f0-9]{64}$/); assert.equal(stored[`${purpose}TokenHash`], authEmail.hash(raw));
    assert.ok(stored[`${purpose}ExpiresAt`].getTime() > Date.now() + (purpose === 'reset' ? 29 : 1439) * 60000);
    assert.equal(logs.length, 0);
});

test('Brevo auth failure releases only the issued reset token and exposes no provider body', async () => {
    mock.method(User, 'findOneAndUpdate', async () => account);
    let cleanup;
    mock.method(User, 'updateOne', async (filter, update) => { cleanup = { filter, update }; });
    mock.method(global, 'fetch', async () => new Response(JSON.stringify({ message: 'fake-brevo-only private-token student@example.test' }), { status: 401 }));
    await assert.rejects(authEmail.issue(account, 'reset'), error => error.code === 'EMAIL_BREVO_AUTH');
    assert.equal(cleanup.filter._id, ids.buyer); assert.match(cleanup.filter.resetTokenHash, /^[a-f0-9]{64}$/);
    assert.equal(cleanup.update.$unset.resetSentAt, 1);
    for (const secret of ['fake-brevo-only', 'private-token', 'student@example.test']) assert.ok(!JSON.stringify(logs).includes(secret));
});

function paidOrder(kind) {
    const order = { _id: ids.order, student: ids.buyer, kind, status: 'paid', reference: 'GC0123456789ABCDEF0123',
        amount: 100000, emailAttempts: 1, enrollment: ids.enrollment, enrollments: [ids.enrollment], tuition: ids.fee,
        customerEmail: account.email, lineItems: [{ enrollment: ids.enrollment, title: 'Fingerstyle' }] };
    const updates = [];
    mock.method(Checkout, 'findOneAndUpdate', () => query(order));
    mock.method(Checkout, 'updateOne', async (_, change) => { updates.push(change); return { matchedCount: 1 }; });
    mock.method(Enrollment, 'updateOne', async () => {});
    const registration = { _id: ids.enrollment, course: ids.course, status: 'confirmed', accessCode: 'GC11111111111111111111' };
    mock.method(Enrollment, 'findById', () => query(registration));
    mock.method(Enrollment, 'find', () => query([registration]));
    mock.method(User, 'findById', () => query(account));
    mock.method(Course, 'findById', () => query({ title: 'Fingerstyle' }));
    mock.method(tuition, 'fulfill', async () => {});
    mock.method(Fee, 'findById', () => query({ title: 'Học phí', period: '2026-11', courseTitle: 'Guitar', className: 'Lớp tối' }));
    return { order, updates };
}

for (const kind of ['course', 'cart', 'tuition']) test(`${kind} paid email reaches Brevo and retains the existing success bookkeeping`, async () => {
    const { order, updates } = paidOrder(kind);
    await payments.deliverEmail(order._id);
    assert.equal(sent.length, 1); assert.deepEqual(sent[0].to, [{ email: account.email }]);
    assert.ok(updates.at(-1).$set.emailSentAt instanceof Date); assert.equal(updates.at(-1).$unset.emailLockUntil, 1);
    assert.equal(order.status, 'paid');
    assert.ok(sent[0].textContent.includes(kind === 'tuition' ? '/student/tuition' : '/activate'));
    if (kind !== 'tuition') assert.ok(sent[0].textContent.includes('GC11111111111111111111'));
});

for (const kind of ['digital', 'cart']) test(`${kind} email sends the complete tab bundle in one request with original links`, async () => {
    const { order, updates } = paidOrder(kind);
    order.digitalItems = [{ product: ids.product, title: 'Tab A', price: 1000 }];
    const text = 'Tải tab: https://center.example.test/api/tabs/delivery/order/tab?token=fake-private-download-token\nVideo: https://video.example.test/demo';
    mock.method(purchases, 'emailBundle', async () => ({ text, attachments: [
        { filename: 'Tab-A.pdf', content: Buffer.from('%PDF-tab-a') }, { filename: 'Tab-B.pdf', content: Buffer.from('%PDF-tab-b') },
    ] }));
    await payments.deliverEmail(order._id);
    assert.equal(sent.length, 1); assert.ok(sent[0].textContent.includes(text));
    assert.equal(sent[0].attachment.length, 2); assert.ok(updates.at(-1).$set.emailSentAt instanceof Date);
    assert.ok(!JSON.stringify(logs).includes('fake-private-download-token'));
});

for (const status of [401, 429, 503]) test(`Brevo ${status} leaves payment paid and schedules existing durable email retry`, async () => {
    const { order, updates } = paidOrder('course');
    mock.method(global, 'fetch', async () => new Response('private-provider-response', { status }));
    await payments.deliverEmail(order._id);
    assert.equal(order.status, 'paid'); assert.equal(updates.length, 2);
    assert.ok(updates.at(-1).$set.emailNextAttemptAt > new Date()); assert.equal(updates.at(-1).$set.emailSentAt, undefined);
    assert.equal(updates.at(-1).$set.status, undefined); assert.equal(updates.at(-1).$unset.emailLockUntil, 1);
    assert.ok(!JSON.stringify(logs).includes('private-provider-response'));
});

test('tuition notice uses Brevo; an outage retains the existing notice retry and fee status', async () => {
    const fee = { _id: ids.fee, student: ids.buyer, status: 'pending', title: 'Học phí tháng', courseTitle: 'Guitar', className: 'Lớp tối',
        period: '2026-11', amount: 100000, dueDate: new Date('2026-11-30T00:00:00Z'), noticeAttempts: 1 };
    const updates = [];
    mock.method(Fee, 'findOneAndUpdate', async () => fee);
    mock.method(Fee, 'updateOne', async (_, update) => { updates.push(update); });
    mock.method(User, 'findById', () => query(account));
    await tuition.sendNotice(ids.fee);
    assert.equal(sent.length, 1); assert.ok(sent[0].textContent.includes(`/student/tuition?fee=${ids.fee}`));
    assert.ok(updates[0].$set.noticeSentAt instanceof Date);
    mock.method(global, 'fetch', async () => new Response('{}', { status: 503 }));
    await tuition.sendNotice(ids.fee);
    assert.ok(updates[1].$set.noticeNextAttemptAt > new Date()); assert.equal(updates[1].$set.noticeSentAt, undefined);
    assert.equal(fee.status, 'pending');
});
