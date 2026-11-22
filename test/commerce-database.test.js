const { test, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Enrollment = require('../src/modules/enrollments/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const Course = require('../src/modules/courses/model.js');
const Coupon = require('../src/modules/payments/coupon.model.js');
const claims = require('../src/modules/payments/claims.js');
const preparation = require('../src/modules/payments/preparation.js');
const payments = require('../src/modules/payments/service.js');
const Transaction = require('../src/modules/payments/transaction.model.js');
const SyncState = require('../src/modules/payments/reconciliation.model.js');
const transactions = require('../src/modules/payments/transactions.js');
const coupons = require('../src/modules/payments/coupons.js');
const originalEnv = { ...process.env };
const enabled = !!process.env.TEST_MONGODB_URI;
const id = () => new mongoose.Types.ObjectId();
before(async () => {
    if (!enabled) return;
    assert.match(process.env.TEST_MONGODB_URI, /^mongodb:\/\/127\.0\.0\.1:\d+\/dat_commerce_test_[a-f0-9]{32}$/,
        'Use npm run test:db; never use production credentials for integration tests');
    await mongoose.connect(process.env.TEST_MONGODB_URI, { autoIndex: false, autoCreate: false, maxPoolSize: 5 });
    for (const model of [Enrollment, Checkout, Course, Coupon, Transaction, SyncState]) await model.createIndexes();
});
afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; });
after(async () => { if (enabled) await mongoose.disconnect(); });

async function fixture() {
    const student = id(), course = await Course.create({ title: `Isolated course ${id()}`, price: 1000, onlineFormats: ['self_paced'] });
    const enrollment = await Enrollment.create({ student, course: course._id, status: 'pending', enrollmentType: 'online_self_paced' });
    const order = await Checkout.create({ student, enrollment: enrollment._id, kind: 'course', ready: false,
        lineItems: [{ course: course._id, enrollment: enrollment._id, title: course.title, price: course.price }],
        amount: course.price, originalAmount: course.price, reference: payments.code(), accountNumber: 'fixture', bank: 'Fixture' });
    return { student, course, enrollment, order };
}

test('isolated MongoDB A03: only one concurrent order can own an enrollment, even after a lease expires', { skip: !enabled }, async () => {
    const { enrollment } = await fixture(), first = id(), second = id();
    const results = await Promise.all([claims.claim([enrollment._id], first), claims.claim([enrollment._id], second)]);
    assert.equal(results.filter(Boolean).length, 1);
    const owner = (await Enrollment.findById(enrollment._id)).paymentOrder;
    await Enrollment.updateOne({ _id: enrollment._id }, { $set: { paymentLockUntil: new Date(0) } });
    const other = String(owner) === String(first) ? second : first;
    assert.equal(await claims.claim([enrollment._id], other), false);
    assert.equal(String((await Enrollment.findById(enrollment._id)).paymentOrder), String(owner));
});

test('isolated MongoDB A09: prepared orders resume and concurrent publishers return one immutable invoice', { skip: !enabled }, async () => {
    const { order } = await fixture();
    const results = await Promise.allSettled([preparation.prepare(order), preparation.prepare(order)]);
    assert.ok(results.some(result => result.status === 'fulfilled'));
    const stored = await Checkout.findById(order._id);
    assert.equal(stored.ready, true); assert.equal(stored.amount, 1000); assert.equal(stored.reference, order.reference);
    assert.equal((await preparation.prepare(stored)).reference, order.reference);
    assert.equal(await Checkout.countDocuments({ enrollment: order.enrollment }), 1);
});

test('isolated MongoDB A03: a competing cart is retired without deleting history or releasing the winning invoice', { skip: !enabled }, async () => {
    const { order, student, enrollment, course } = await fixture();
    await preparation.prepare(order);
    const competing = await Checkout.create({ kind: 'cart', student, enrollments: [enrollment._id], ready: false,
        cartKey: String(id()), amount: 1000, reference: payments.code(), accountNumber: 'fixture', bank: 'Fixture',
        lineItems: [{ course: course._id, enrollment: enrollment._id, title: course.title, price: 1000 }] });
    await assert.rejects(preparation.prepare(competing), error => error.code === 'ENROLLMENT_RESERVED');
    assert.ok((await Checkout.findById(competing._id)).preparationAbandonedAt);
    assert.equal((await Checkout.findById(order._id)).ready, true);
    assert.equal(String((await Enrollment.findById(enrollment._id)).paymentOrder), String(order._id));
});

let transactionNumber = 100000;
const bankEvent = order => ({ id: ++transactionNumber, transferType: 'in', transferAmount: order.amount,
    accountNumber: order.accountNumber, content: order.reference });

test('isolated MongoDB A04: concurrent webhook replays commit one payment and repair access idempotently', { skip: !enabled }, async () => {
    const { order, enrollment } = await fixture(); await preparation.prepare(order);
    const payload = bankEvent(order);
    await Promise.all(Array.from({ length: 8 }, () => transactions.receive(payload)));
    await transactions.receive(payload);
    const paid = await Checkout.findById(order._id);
    assert.equal(paid.status, 'paid'); assert.equal(paid.transactionId, String(payload.id));
    const access = await Enrollment.findById(enrollment._id).select('+accessCode');
    assert.equal(access.status, 'confirmed'); assert.ok(access.accessCode); assert.equal(access.activatedAt, undefined);
    assert.equal((await Transaction.findById(String(payload.id))).state, 'matched');
    assert.equal(await Transaction.countDocuments({ _id: String(payload.id) }), 1);
    await transactions.receive({ ...payload, id: ++transactionNumber });
    assert.equal((await Transaction.findById(String(transactionNumber))).reason, 'ALREADY_PAID');
    assert.equal((await Checkout.findById(order._id)).transactionId, String(payload.id));
});

test('isolated MongoDB A04: mismatches and changed transaction payloads are durable and never unlock a course', { skip: !enabled }, async () => {
    const { order, enrollment } = await fixture(); await preparation.prepare(order);
    const mismatch = { ...bankEvent(order), transferAmount: order.amount + 1 };
    await transactions.receive(mismatch);
    assert.equal((await Transaction.findById(String(mismatch.id))).reason, 'AMOUNT_MISMATCH');
    await transactions.receive({ ...mismatch, transferAmount: order.amount });
    assert.equal((await Transaction.findById(String(mismatch.id))).reason, 'TRANSACTION_CHANGED');
    assert.equal((await Checkout.findById(order._id)).status, 'pending');
    assert.equal((await Enrollment.findById(enrollment._id)).status, 'pending');
    const missing = { ...bankEvent(order), content: 'no code' }; await transactions.receive(missing);
    assert.equal((await Transaction.findById(String(missing.id))).reason, 'REFERENCE_MISSING');
});

test('isolated MongoDB A04: journal failure refuses ACK; crash after payment is repaired by event retry', { skip: !enabled }, async () => {
    const { order, enrollment } = await fixture(); await preparation.prepare(order);
    const payload = bankEvent(order);
    const failure = mock.method(Transaction, 'findOneAndUpdate', () => { throw new Error('Fixture DB failure'); });
    await assert.rejects(transactions.receive(payload), /Fixture DB failure/); failure.mock.restore();
    assert.equal((await Checkout.findById(order._id)).status, 'pending');
    const grant = mock.method(payments, 'fulfill', async () => { throw new Error('Fixture grant crash'); });
    await assert.rejects(transactions.receive(payload), /Fixture grant crash/); grant.mock.restore();
    assert.equal((await Checkout.findById(order._id)).status, 'paid');
    assert.equal((await Transaction.findById(String(payload.id))).state, 'failed');
    await transactions.processEvent(String(payload.id));
    assert.equal((await Enrollment.findById(enrollment._id)).status, 'confirmed');
});

function emailFixture() {
    Object.assign(process.env, { EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'isolated-test-only',
        BREVO_SENDER_EMAIL: 'sender@example.test', APP_URL: 'https://center.example.test' });
    mock.method(require('../src/modules/users/model.js'), 'findById', async () => ({ name: 'Fixture buyer', email: 'buyer@example.test' }));
    mock.method(require('nodemailer'), 'createTransport', () => assert.fail('No real SMTP allowed'));
    mock.method(console, 'error', () => {});
}

test('isolated MongoDB A05: a missing tab attachment still sends all course codes and all protected links in one email', { skip: !enabled }, async () => {
    emailFixture();
    const { order, enrollment } = await fixture();
    const items = ['Missing tab', 'Available tab'].map(title => ({ product: id(), title, price: 100,
        tabFilename: `${id()}.pdf`, demoVideoUrl: 'https://video.example.test/demo', token: 'a'.repeat(64) }));
    await Checkout.updateOne({ _id: order._id }, { $set: { kind: 'cart', ready: true, status: 'paid', enrollments: [enrollment._id], digitalItems: items }, $unset: { enrollment: 1 } });
    const storage = require('../src/shared/storage/objects.js');
    mock.method(storage, 'enabled', () => true);
    let calls = 0;
    mock.method(storage, 'attachment', async () => { if (++calls === 1) throw new Error('Fixture missing B2 file');
        return { attachment: { filename: 'Available.pdf', content: Buffer.from('%PDF fixture') }, size: 12 }; });
    const requests = [];
    mock.method(global, 'fetch', async (_, options) => { requests.push(JSON.parse(options.body)); return Response.json({ messageId: 'fixture-mail' }, { status: 201 }); });
    await payments.deliverEmail(order._id); await payments.deliverEmail(order._id);
    assert.equal(requests.length, 1); assert.equal(requests[0].attachment.length, 1);
    const registration = await Enrollment.findById(enrollment._id).select('+accessCode');
    assert.ok(requests[0].textContent.includes(registration.accessCode));
    for (const item of items) { assert.ok(requests[0].textContent.includes(item.title)); assert.ok(requests[0].textContent.includes(`item=${item.product}`)); }
    const saved = await Checkout.findById(order._id);
    assert.ok(saved.emailSentAt); assert.equal(saved.emailWarnings.length, 1);
});

test('isolated MongoDB A06: provider acceptance followed by a DB ACK failure reuses the exact Brevo payload/key', { skip: !enabled }, async () => {
    emailFixture(); const { order } = await fixture();
    await Checkout.updateOne({ _id: order._id }, { $set: { ready: true, status: 'paid' } });
    const update = Checkout.updateOne.bind(Checkout); let failed = false;
    mock.method(Checkout, 'updateOne', (filter, change, options) => {
        if (change.$set?.emailSentAt && !failed) { failed = true; throw new Error('Fixture ACK unavailable'); }
        return update(filter, change, options);
    });
    const requests = [];
    mock.method(global, 'fetch', async (_, options) => { requests.push(JSON.parse(options.body));
        return requests.length === 1 ? Response.json({ messageId: 'fixture-mail' }, { status: 201 })
            : Response.json({ code: 'duplicate_parameter', message: 'Email for idempotency key already processed' }, { status: 400 }); });
    await payments.deliverEmail(order._id); await payments.deliverEmail(order._id);
    assert.equal(requests.length, 2); assert.deepEqual(requests[0], requests[1]);
    assert.match(requests[0].headers.idempotencyKey, /^[a-f\d-]{36}$/);
    assert.ok((await Checkout.findById(order._id)).emailSentAt);
});

test('isolated MongoDB A06: uncertain sends outside Brevo TTL park for review instead of sending a duplicate', { skip: !enabled }, async () => {
    emailFixture(); const { order } = await fixture();
    await Checkout.updateOne({ _id: order._id }, { $set: { ready: true, status: 'paid', emailProvider: 'brevo',
        emailDeliveryState: 'sending', emailDeliveryStartedAt: new Date(Date.now() - 31 * 60000) } });
    mock.method(global, 'fetch', () => assert.fail('Must not resend after the provider deduplication TTL'));
    await payments.deliverEmail(order._id);
    const saved = await Checkout.findById(order._id);
    assert.equal(saved.status, 'paid'); assert.equal(saved.emailDeliveryState, 'uncertain');
});

test('isolated MongoDB A07: coupon holds expire without consuming usage, and late payments retain their promised price', { skip: !enabled }, async () => {
    const first = await fixture(), second = await fixture();
    const coupon = await Coupon.create({ code: String(id()).toUpperCase(), discountType: 'fixed', discountValue: 100, usageLimit: 1 });
    const results = await Promise.allSettled([coupons.reserve(coupon, first.student, first.order._id), coupons.reserve(coupon, second.student, second.order._id)]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    let saved = await Coupon.findById(coupon._id);
    assert.equal(saved.usedCount, 0); assert.equal(saved.reservations.length, 1);
    const owner = String(saved.reservations[0].checkout) === String(first.order._id) ? first : second;
    const next = owner === first ? second : first;
    await Coupon.updateOne({ _id: coupon._id }, { $set: { 'reservations.0.expiresAt': new Date(0) } });
    await coupons.expire(); saved = await Coupon.findById(coupon._id);
    await coupons.reserve(saved, next.student, next.order._id);
    for (const entry of [next, owner]) {
        await Checkout.updateOne({ _id: entry.order._id }, { $set: { ready: true, status: 'paid', coupon: coupon._id, amount: 900,
            expiresAt: new Date(0), paidAt: new Date() } });
        const paid = await Checkout.findById(entry.order._id); await payments.fulfill(paid); await payments.fulfill(paid);
        assert.equal((await Checkout.findById(entry.order._id)).amount, 900);
    }
    saved = await Coupon.findById(coupon._id);
    assert.equal(saved.usedCount, 2); assert.equal(saved.usedBy.length, 2); assert.equal(saved.reservations.length, 0);
    assert.ok(saved.usedBy.every(entry => entry.latePayment));
});

test('isolated MongoDB A04: missed webhooks are recovered with numeric IDs and a durable cursor; failed/truncated API responses never advance it', { skip: !enabled }, async () => {
    const { order } = await fixture(); await preparation.prepare(order);
    const payload = bankEvent(order), urls = [];
    Object.assign(process.env, { SEPAY_RECONCILIATION_ENABLED: 'true', SEPAY_API_TOKEN: 'fixture-read-only-token', SEPAY_ACCOUNT_NUMBER: 'fixture' });
    let mode = 'success';
    mock.method(global, 'fetch', async (url, options) => {
        assert.equal(url.origin + url.pathname, 'https://my.sepay.vn/userapi/transactions/list'); urls.push(new URL(url));
        assert.equal(options.method || 'GET', 'GET');
        if (mode === 'failure') return new Response('Do not log this provider body', { status: 503 });
        return Response.json({ status: 200, error: null, transactions: mode === 'truncated' ? Array(5000).fill({}) : [{
            id: String(payload.id), account_number: payload.accountNumber, amount_in: String(payload.transferAmount) + '.00',
            amount_out: '0.00', transaction_content: payload.content,
        }] });
    });
    const sync = require('../src/modules/payments/reconciliation.js');
    assert.equal((await sync.sync()).received, 1);
    assert.equal((await Checkout.findById(order._id)).status, 'paid');
    assert.equal((await SyncState.findById('sepay-v1')).lastTransactionId, String(payload.id));
    mode = 'failure'; await SyncState.updateOne({ _id: 'sepay-v1' }, { $set: { nextRunAt: new Date(0) } });
    await assert.rejects(sync.sync(), error => error.code === 'SEPAY_RECONCILIATION_HTTP_503');
    assert.equal(urls[1].searchParams.get('since_id'), String(payload.id - 100));
    assert.equal((await SyncState.findById('sepay-v1')).lastTransactionId, String(payload.id));
    mode = 'truncated'; await SyncState.updateOne({ _id: 'sepay-v1' }, { $set: { nextRunAt: new Date(0) } });
    await assert.rejects(sync.sync(), error => error.code === 'SEPAY_RECONCILIATION_LIMIT');
    assert.equal((await SyncState.findById('sepay-v1')).lastTransactionId, String(payload.id));
});

test('isolated MongoDB A06: concurrent intentional resend requests queue a single new delivery generation', { skip: !enabled }, async () => {
    const { order } = await fixture();
    await Checkout.updateOne({ _id: order._id }, { $set: { ready: true, status: 'paid', emailDeliveryState: 'uncertain',
        emailLockToken: 'expired-worker', emailLockUntil: new Date(0) } });
    const saved = await Checkout.findById(order._id), resend = require('../src/modules/payments/mail-delivery.js').queueResend;
    const results = await Promise.allSettled([resend(saved), resend(saved)]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const queued = await Checkout.findById(order._id);
    assert.equal(queued.emailVersion, 1); assert.equal(queued.emailDeliveryState, 'pending');
    assert.equal(queued.status, 'paid');
    const stale = await Checkout.updateOne({ _id: order._id, emailLockToken: 'expired-worker' }, { $set: { emailDeliveryState: 'sent' } });
    assert.equal(stale.matchedCount, 0);
});

test('isolated MongoDB A03: the admin report detects historical paid overlaps without changing either payment', { skip: !enabled }, async () => {
    const { order, course, enrollment, student } = await fixture();
    await Checkout.updateOne({ _id: order._id }, { $set: { ready: true, status: 'paid', paidAt: new Date() } });
    const legacy = await Checkout.create({ kind: 'cart', student, enrollments: [enrollment._id],
        lineItems: [{ course: course._id, enrollment: enrollment._id, title: course.title, price: 1000 }],
        ready: true, status: 'paid', paidAt: new Date(), amount: 1000, reference: payments.code(), bank: 'Fixture', accountNumber: 'fixture' });
    const before = await Checkout.find({ _id: { $in: [order._id, legacy._id] } }).lean();
    const duplicates = await require('../src/modules/payments/health.js').paidDuplicates();
    const match = duplicates.find(item => String(item._id) === String(enrollment._id));
    assert.ok(match); assert.equal(match.checkouts.length, 2); assert.equal(match.courseTitle, course.title);
    assert.deepEqual(await Checkout.find({ _id: { $in: [order._id, legacy._id] } }).lean(), before);
});

test('isolated MongoDB A09: a stale preparation worker cannot publish or clear a newer workers invoice', { skip: !enabled, timeout: 10000 }, async () => {
    const { order } = await fixture();
    const claim = claims.claim; let calls = 0, unblock, waiting;
    const ready = new Promise(resolve => { waiting = resolve; });
    const barrier = new Promise(resolve => { unblock = resolve; });
    mock.method(claims, 'claim', async (...args) => { if (++calls === 1) { waiting(); await barrier; } return claim(...args); });
    const stale = preparation.prepare(order);
    const failure = assert.rejects(stale, error => error.code === 'CHECKOUT_PREPARING');
    await ready;
    await Checkout.updateOne({ _id: order._id }, { $set: { preparationLockUntil: new Date(0) } });
    let current;
    try { current = await preparation.prepare(order); } finally { unblock(); }
    await failure;
    assert.equal(current.ready, true);
    const saved = await Checkout.findById(order._id);
    assert.equal(saved.reference, order.reference); assert.equal(saved.ready, true); assert.equal(saved.preparationAbandonedAt, undefined);
});

test('isolated MongoDB A06: ambiguous legacy email attempts require review before a new provider request', { skip: !enabled }, async () => {
    emailFixture(); const { order } = await fixture();
    await Checkout.updateOne({ _id: order._id }, { $set: { ready: true, status: 'paid', emailAttempts: 1 }, $unset: { emailDeliveryState: 1 } });
    mock.method(global, 'fetch', () => assert.fail('Legacy attempts have no safe retry key'));
    await payments.deliverEmail(order._id);
    const saved = await Checkout.findById(order._id);
    assert.equal(saved.status, 'paid'); assert.equal(saved.emailDeliveryState, 'uncertain');
});

test('isolated MongoDB: complete backend startup initializes indexes, serves health/login, and stops all its workers', { skip: !enabled, timeout: 20000 }, async () => {
    assert.equal(process.env.MONGODB_URI, process.env.TEST_MONGODB_URI);
    Object.assign(process.env, { NODE_ENV: 'test', PORT: '0', FILE_STORAGE: 'local', EMAIL_PROVIDER: 'smtp',
        SMTP_HOST: 'fixture.invalid', SMTP_FROM: 'sender@example.test', SMTP_USER: '', SMTP_PASS: '',
        APP_URL: 'https://center.example.test', JWT_SECRET: 'isolated-backend-test-only-secret', MONGODB_DNS_SERVERS: '',
        SEPAY_RECONCILIATION_ENABLED: 'false', SEPAY_API_TOKEN: '', JOBS_API_KEY: '' });
    mock.method(require('nodemailer'), 'createTransport', () => ({ sendMail: async () => ({ messageId: 'fixture-only' }), close() {} }));
    mock.method(console, 'log', () => {});
    const { server, stop } = await require('../src/server.js').start();
    try {
        const base = `http://127.0.0.1:${server.address().port}`;
        assert.equal((await fetch(base + '/health/ready')).status, 200);
        assert.equal((await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ email: 'nobody@example.test', password: 'fixture-password-only' }) })).status, 401);
        assert.equal((await fetch(base + '/api/courses')).status, 200);
        assert.equal(mongoose.connection.host, '127.0.0.1');
    } finally { await stop(); }
    assert.equal(server.listening, false); assert.equal(mongoose.connection.readyState, 0);
});
