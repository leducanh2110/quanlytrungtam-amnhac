const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Checkout = require('../src/modules/payments/checkout.model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const Course = require('../src/modules/courses/model.js');
const User = require('../src/modules/users/model.js');
const controller = require('../src/modules/enrollments/online.controller.js');
const payments = require('../src/modules/payments/service.js');
const nodemailer = require('nodemailer');

const reference = 'GC0123456789ABCDEF0123';
const id = () => new mongoose.Types.ObjectId().toString();
const originalEnv = { ...process.env };
beforeEach(() => {
    require('./helpers/payment-journal.cjs').install(mock);
    process.env.SEPAY_WEBHOOK_API_KEY = 'test-secret';
    process.env.SEPAY_BIDV_VA = '96247TESTONLY';
    mock.method(require('../src/modules/payments/preparation.js'), 'prepare', async order => {
        order.ready = true; if (order.amount === 0) { order.status = 'paid'; order.paidAt = new Date(); } return order;
    });
});
beforeEach(() => mock.method(User, 'updateOne', async () => ({})));
afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; });
const response = () => ({ statusCode: 200, status(value) { this.statusCode = value; return this; }, json(value) { this.data = value; return this; } });
const next = error => { throw error; };
const request = overrides => ({
    get: () => 'Apikey test-secret',
    body: { id: 123, transferType: 'in', transferAmount: 100000, accountNumber: '012345', gateway: 'BIDV', subAccount: '96247TESTONLY', content: `payment ${reference}` },
    ...overrides,
});
const order = overrides => ({ _id: id(), enrollment: id(), reference, amount: 100000,
    accountNumber: '012345', bank: 'TestBank', status: 'pending', ...overrides });

test('webhook rejects an invalid shared key before looking up a payment', async () => {
    const lookup = mock.method(Checkout, 'findOne', () => { throw new Error('should not query'); });
    const res = response();
    await controller.webhook(request({ get: () => 'Apikey wrong' }), res, next);
    assert.equal(res.statusCode, 401); assert.equal(lookup.mock.callCount(), 0);
});

test('webhook fails closed without configuration', async () => {
    delete process.env.SEPAY_WEBHOOK_API_KEY;
    const res = response(); await controller.webhook(request(), res, next);
    assert.equal(res.statusCode, 503);
});

test('outgoing transfers cannot pay an order', async () => {
    const lookup = mock.method(Checkout, 'findOne', () => { throw new Error('should not query'); });
    const req = request(); req.body.transferType = 'out';
    const res = response(); await controller.webhook(req, res, next);
    assert.deepEqual(res.data, { success: true }); assert.equal(lookup.mock.callCount(), 0);
});

for (const [name, change] of [
    ['wrong amount', { transferAmount: 99999 }],
    ['wrong VA', { subAccount: '96247OTHERFIXTURE' }],
    ['missing VA', { subAccount: null, accountNumber: '96247TESTONLY' }],
    ['wrong bank', { gateway: 'MBBank' }],
]) test(`webhook ignores ${name}`, async () => {
    mock.method(Checkout, 'findOne', async () => order());
    const update = mock.method(Checkout, 'findOneAndUpdate', () => { throw new Error('should not mark paid'); });
    const req = request(); Object.assign(req.body, change);
    const res = response(); await controller.webhook(req, res, next);
    assert.deepEqual(res.data, { success: true }); assert.equal(update.mock.callCount(), 0);
});

test('matching payment is recorded atomically and grants enrollment once', async () => {
    const pending = order();
    mock.method(Checkout, 'findOne', async () => pending);
    const update = mock.method(Checkout, 'findOneAndUpdate', async (filter, change) => {
        assert.equal(filter.status, 'pending'); assert.equal(change.$set.transactionId, '123');
        assert.equal(change.$set.accountNumber, '96247TESTONLY'); assert.equal(change.$set.bank, 'BIDV');
        return { ...pending, ...change.$set };
    });
    const fulfill = mock.method(payments, 'fulfill', async paid => assert.equal(paid.status, 'paid'));
    const res = response(); await controller.webhook(request(), res, next);
    await controller.webhook(request(), response(), next);
    assert.deepEqual(res.data, { success: true }); assert.equal(update.mock.callCount(), 1); assert.equal(fulfill.mock.callCount(), 1);
});
test('a matching late transfer is acknowledged durably but cannot pay a cancelled order', async () => {
    const pending = order({ expiresAt: new Date(Date.now() - 3600000), cancellationCleanedAt: new Date() });
    mock.method(Checkout, 'findOne', async () => pending);
    mock.method(Checkout, 'findOneAndUpdate', (filter, change) => {
        assert.equal(change.$set.status, 'cancelled'); return { select: async () => ({ ...pending, ...change.$set }) };
    });
    const fulfill = mock.method(payments, 'fulfill', async paid => { assert.equal(paid.status, 'paid'); assert.equal(paid.amount, pending.amount); });
    const res = response(); await controller.webhook(request(), res, next);
    assert.deepEqual(res.data, { success: true }); assert.equal(fulfill.mock.callCount(), 0);
});

test('webhook replay repairs fulfillment without a second payment update', async () => {
    mock.method(Checkout, 'findOne', async () => order({ status: 'paid', transactionId: '123' }));
    const update = mock.method(Checkout, 'findOneAndUpdate', () => { throw new Error('no second update'); });
    const fulfill = mock.method(payments, 'fulfill', async () => {});
    const res = response(); await controller.webhook(request(), res, next);
    assert.deepEqual(res.data, { success: true }); assert.equal(update.mock.callCount(), 0); assert.equal(fulfill.mock.callCount(), 1);
});

test('a transaction already used by another order cannot grant access', async () => {
    mock.method(Checkout, 'findOne', async () => order());
    mock.method(Checkout, 'findOneAndUpdate', async () => { const error = new Error('duplicate'); error.code = 11000; throw error; });
    const fulfill = mock.method(payments, 'fulfill', async () => {});
    const res = response(); await controller.webhook(request(), res, next);
    assert.deepEqual(res.data, { success: true }); assert.equal(fulfill.mock.callCount(), 0);
});

test('ambiguous transfer memos cannot pay two orders', async () => {
    const lookup = mock.method(Checkout, 'findOne', () => { throw new Error('no match'); });
    const req = request(); req.body.content += ' GCFFFFFFFFFFFFFFFFFFFF';
    const res = response(); await controller.webhook(req, res, next);
    assert.deepEqual(res.data, { success: true }); assert.equal(lookup.mock.callCount(), 0);
});


test('activation is restricted to the buyer and confirmed payment', async () => {
    const student = id();
    mock.method(Enrollment, 'findOneAndUpdate', async filter => {
        assert.equal(filter.student, student); assert.equal(filter.status, 'confirmed');
        assert.equal(filter.accessCode, reference); return null;
    });
    const res = response(); await controller.activate({ body: { code: reference }, user: { id: student } }, res, next);
    assert.equal(res.statusCode, 400);
});

test('paid but unactivated enrollment cannot read lessons', async () => {
    mock.method(Enrollment, 'findOne', async () => ({ status: 'confirmed' }));
    const res = response(); await controller.content({ params: { id: id() }, user: { id: id() } }, res, next);
    assert.equal(res.statusCode, 403);
});

test('private URLs are excluded from public course query defaults', () => {
    assert.equal(Course.schema.path('lessons').options.select, false);
    assert.equal(Enrollment.schema.path('accessCode').options.select, false);
    const result = payments.serializeCheckout(order({ accessCode: 'secret' }));
    assert.equal(Object.hasOwn(result, 'accessCode'), false);
    assert.match(result.qrUrl, /amount=100000/); assert.match(result.qrUrl, /des=GC/);
});

test('unsafe lesson links and fractional VND prices fail validation', () => {
    const course = new Course({ title: 'Test', price: 1.5, lessons: [{ title: 'Video', videoUrl: 'javascript:alert(1)' }] });
    const error = course.validateSync();
    assert.ok(error.errors.price); assert.ok(error.errors['lessons.0.videoUrl']);
});



test('email failure preserves paid status and schedules durable retry; retry sends same code', async () => {
    process.env.SMTP_HOST = 'smtp.example'; process.env.SMTP_FROM = 'center@example.com'; process.env.APP_URL = 'https://center.example';
    const paid = order({ status: 'paid', emailAttempts: 1, student: id() });
    mock.method(Checkout, 'findOneAndUpdate', () => ({ select: async () => paid }));
    const updates = [];
    mock.method(Checkout, 'updateOne', async (filter, change) => { updates.push(change); return { matchedCount: 1 }; });
    mock.method(Enrollment, 'updateOne', async () => {});
    mock.method(Enrollment, 'findById', () => ({ select: async () => ({ course: id(), status: 'confirmed', accessCode: reference }) }));
    mock.method(User, 'findById', async () => ({ email: 'student@example.com', name: 'Student' }));
    mock.method(Course, 'findById', async () => ({ title: 'Guitar' }));
    let fail = true; let delivered;
    mock.method(nodemailer, 'createTransport', () => ({ sendMail: async mail => {
        if (fail) throw new Error('SMTP down'); delivered = mail;
    } }));
    mock.method(console, 'error', () => {});
    await payments.deliverEmail(paid._id);
    assert.ok(updates.at(-1).$set.emailNextAttemptAt instanceof Date);
    assert.equal(updates.at(-1).$set.status, undefined);
    fail = false;
    await payments.deliverEmail(paid._id);
    assert.equal(delivered.to, 'student@example.com'); assert.match(delivered.text, new RegExp(reference));
    assert.ok(updates.at(-1).$set.emailSentAt instanceof Date);
});


test('checkout snapshots server price and ignores a client-supplied amount', async () => {
    mock.method(require('../src/modules/payments/claims.js'), 'claim', async () => true);
    const enrollment = { _id: id(), course: id(), status: 'pending', enrollmentType: 'online_self_paced' };
    mock.method(Enrollment, 'findOne', async filter => {
        assert.equal(filter.student, 'buyer'); return enrollment;
    });
    mock.method(Checkout, 'findOne', async () => null);
    mock.method(Course, 'findById', async () => ({ price: 250000 }));
    mock.method(payments, 'paymentConfig', () => ({ bank: 'TestBank', accountNumber: '012345' }));
    mock.method(Checkout, 'create', async data => ({ _id: id(), status: 'pending', ...data }));
    const res = response(); await controller.checkout({ params: { id: enrollment._id }, user: { id: 'buyer' }, body: { amount: 1 } }, res, next);
    assert.equal(res.data.amount, 250000); assert.equal(res.data.status, 'pending');
});

test('a free course grants enrollment without waiting for a bank transaction', async () => {
    mock.method(require('../src/modules/payments/claims.js'), 'claim', async () => true);
    mock.method(Enrollment, 'findOne', async () => ({ _id: id(), course: id(), status: 'pending', enrollmentType: 'online_self_paced' }));
    mock.method(Checkout, 'findOne', async () => null);
    mock.method(Course, 'findById', async () => ({ price: 0 }));
    mock.method(payments, 'paymentConfig', () => ({ bank: 'TestBank', accountNumber: '012345' }));
    mock.method(Checkout, 'create', async data => ({ _id: id(), ...data }));
    const fulfill = mock.method(payments, 'fulfill', async () => {});
    const res = response(); await controller.checkout({ params: { id: id() }, user: { id: id() } }, res, next);
    assert.equal(res.data.status, 'paid'); assert.equal(res.data.qrUrl, null); assert.equal(fulfill.mock.callCount(), 1);
});

test('reopening an existing QR keeps its original price', async () => {
    mock.method(Enrollment, 'findOne', async () => ({ _id: id(), status: 'pending', enrollmentType: 'online_self_paced' }));
    mock.method(Checkout, 'findOne', async () => order());
    const lookup = mock.method(Course, 'findById', () => { throw new Error('must not reprice'); });
    const res = response(); await controller.checkout({ params: { id: id() }, user: { id: id() } }, res, next);
    assert.equal(res.data.amount, 100000); assert.equal(lookup.mock.callCount(), 0);
});


test('database indexes enforce one order per enrollment and one use per transaction', () => {
    const indexes = Checkout.schema.indexes();
    assert.ok(indexes.some(([keys, options]) => keys.enrollment === 1 && options.unique));
    assert.ok(indexes.some(([keys, options]) => keys.transactionId === 1 && options.unique && options.partialFilterExpression));
});
