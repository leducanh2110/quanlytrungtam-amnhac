const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const crypto = require('crypto');
const mongoose = require('mongoose');
const TabProduct = require('../src/modules/tabs/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const controller = require('../src/modules/tabs/controller.js');
const online = require('../src/modules/enrollments/online.controller.js');
const payments = require('../src/modules/payments/service.js');
const nodemailer = require('nodemailer');
const ensureIndexes = require('../src/modules/payments/indexes.js');
const token = 'a'.repeat(64);
const hash = crypto.createHash('sha256').update(token).digest('hex');
const id = () => new mongoose.Types.ObjectId().toString();
const query = result => ({ select: async () => result });
const next = error => { throw error; };
const response = () => ({ statusCode: 200, status(value) { this.statusCode = value; return this; },
    set() { return this; }, json(value) { this.data = value; return this; },
    download(file, name) { this.file = file; this.filename = name; }, redirect(url) { this.redirectTo = url; } });
const originalEnv = { ...process.env };
beforeEach(() => require('./helpers/payment-journal.cjs').install(mock));
afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; });
const product = () => ({ _id: id(), title: 'Guitar song', price: 50000, category: 'tab', active: true,
    tabFilename: 'test-song.pdf', demoVideoUrl: 'https://video.example/demo' });
const digital = () => ({ _id: id(), kind: 'digital', reference: 'GC0123456789ABCDEF0123',
    amount: 50000, accountNumber: '012345', bank: 'Bank', status: 'pending', customerEmail: 'buyer@example.com',
    digitalDelivery: { title: 'Song', tabFilename: 'test-song.pdf', demoVideoUrl: 'https://video.example/demo', token: 'b'.repeat(64) } });

test('public product projection never leaks files or paid videos', () => {
    const value = controller.productPublic(product());
    assert.equal(value.tabFilename, undefined); assert.equal(value.demoVideoUrl, undefined);
    assert.equal(TabProduct.schema.path('tabFilename').options.select, false);
    assert.equal(TabProduct.schema.path('demoVideoUrl').options.select, false);
});

test('digital checkouts require no student or enrollment; course checkouts still do', () => {
    const data = { reference: 'test', amount: 50000, bank: 'Bank', accountNumber: '123456' };
    assert.equal(new Checkout({ ...data, kind: 'digital', customerEmail: 'a@example.com' }).validateSync(), undefined);
    const error = new Checkout({ ...data, kind: 'course' }).validateSync();
    assert.ok(error.errors.student); assert.ok(error.errors.enrollment);
});

test('guest checkout uses server price, hashes the browser token and snapshots delivery', async () => {
    const item = product();
    mock.method(Checkout, 'findOne', () => query(null));
    mock.method(TabProduct, 'findOne', () => query(item));
    mock.method(fs, 'existsSync', () => true);
    mock.method(payments, 'paymentConfig', () => ({ bank: 'Bank', accountNumber: '012345' }));
    let saved;
    mock.method(Checkout, 'create', async data => { saved = data; return { _id: id(), status: 'pending', ...data }; });
    const res = response();
    await controller.createOrder({ get: () => token, body: { productId: item._id, email: 'buyer@example.com', amount: 1 } }, res, next);
    assert.equal(res.statusCode, 201); assert.equal(saved.amount, 50000); assert.equal(saved.student, undefined);
    assert.equal(saved.guestTokenHash, hash); assert.equal(saved.digitalDelivery.demoVideoUrl, item.demoVideoUrl);
    assert.equal(res.data.digitalDelivery, undefined); assert.equal(res.data.guestTokenHash, undefined);
    assert.equal(res.data.customerEmail, 'buyer@example.com');
});

test('a retry with the same browser token reuses its existing order', async () => {
    const order = digital(); order.product = id();
    mock.method(Checkout, 'findOne', () => query(order));
    const create = mock.method(Checkout, 'create', () => { throw new Error('no duplicate'); });
    const res = response();
    await controller.createOrder({ get: () => token, body: { productId: order.product, email: order.customerEmail } }, res, next);
    assert.equal(res.data._id, order._id); assert.equal(create.mock.callCount(), 0);
});

test('the recipient cannot be changed by reusing a purchase token', async () => {
    const order = digital(); order.product = id();
    mock.method(Checkout, 'findOne', () => query(order));
    const res = response();
    await controller.createOrder({ get: () => token, body: { productId: order.product, email: 'other@example.com' } }, res, next);
    assert.equal(res.statusCode, 409);
});

test('an order id alone cannot expose a guest email or payment status', async () => {
    const find = mock.method(Checkout, 'findOne', () => { throw new Error('no query without token'); });
    const res = response(); await controller.status({ params: { id: id() }, get: () => undefined }, res, next);
    assert.equal(res.statusCode, 404); assert.equal(find.mock.callCount(), 0);
});

test('guest order lookups require the matching hashed token', async () => {
    mock.method(Checkout, 'findOne', filter => { assert.equal(filter.guestTokenHash, hash); assert.equal(filter.kind, 'digital'); return query(null); });
    const res = response(); await controller.status({ params: { id: id() }, get: () => token }, res, next);
    assert.equal(res.statusCode, 404);
});

test('unpaid guests cannot request a delivery email', async () => {
    mock.method(Checkout, 'findOne', () => query(digital()));
    const res = response(); await controller.resend({ params: { id: id() }, get: () => token }, res, next);
    assert.equal(res.statusCode, 404);
});

test('a delivery link requires a paid order and the separate email token', async () => {
    mock.method(Checkout, 'findOne', filter => {
        assert.equal(filter.status, 'paid'); assert.equal(filter['digitalDelivery.token'], token); return query(null);
    });
    const res = response(); await controller.download({ params: { id: id(), asset: 'tab' }, query: { token } }, res, next);
    assert.equal(res.statusCode, 404);
});

test('valid paid download uses the private storage directory', async () => {
    const order = digital(); order.status = 'paid';
    mock.method(Checkout, 'findOne', () => query(order));
    mock.method(fs, 'existsSync', () => true);
    const res = response(); await controller.download({ params: { id: order._id, asset: 'tab' }, query: { token } }, res, next);
    assert.match(res.file.replaceAll('\\', '/'), /\/private\/tab-files\/test-song.pdf$/);
    assert.equal(res.filename, `Guitar-${order.reference}.pdf`);
});

test('video delivery uses the purchased snapshot even after a product edit', async () => {
    const order = digital(); order.status = 'paid';
    mock.method(Checkout, 'findOne', () => query(order));
    const res = response(); await controller.download({ params: { id: order._id, asset: 'video' }, query: { token } }, res, next);
    assert.equal(res.redirectTo, order.digitalDelivery.demoVideoUrl);
});

test('digital fulfillment never creates a course enrollment', async () => {
    const update = mock.method(Enrollment, 'updateOne', () => { throw new Error('not a course'); });
    await payments.fulfill({ kind: 'digital', status: 'paid' });
    assert.equal(update.mock.callCount(), 0);
});

test('SePay confirms guest orders with the same global transaction deduplication', async () => {
    process.env.SEPAY_WEBHOOK_API_KEY = 'secret';
    process.env.SEPAY_BIDV_VA = '96247TESTONLY';
    const order = digital();
    mock.method(Checkout, 'findOne', async () => order);
    mock.method(Checkout, 'findOneAndUpdate', async (filter, update) => {
        assert.equal(filter.status, 'pending'); return { ...order, ...update.$set };
    });
    const update = mock.method(Enrollment, 'updateOne', () => { throw new Error('not a course'); });
    const res = response();
    await online.webhook({ get: () => 'Apikey secret', body: { id: 1, transferType: 'in', transferAmount: order.amount,
        accountNumber: 'linked-account-fixture', gateway: 'BIDV', subAccount: '96247TESTONLY', content: order.reference } }, res, next);
    assert.deepEqual(res.data, { success: true }); assert.equal(update.mock.callCount(), 0);
});

test('guest email contains the tab attachment, private links and demo without any login requirement', async () => {
    process.env.APP_URL = 'https://center.example'; process.env.SMTP_FROM = 'center@example.com'; process.env.SMTP_HOST = 'smtp.example';
    const order = digital(); order.status = 'paid';
    mock.method(Checkout, 'findOneAndUpdate', () => query(order));
    const updates = [];
    mock.method(Checkout, 'updateOne', async (filter, update) => { updates.push(update); return { matchedCount: 1 }; });
    mock.method(fs, 'statSync', () => ({ size: 1000 }));
    const read = fs.readFileSync.bind(fs);
    mock.method(fs, 'readFileSync', (file, ...options) => String(file).endsWith('test-song.pdf') ? Buffer.alloc(1000) : read(file, ...options));
    let sent;
    mock.method(nodemailer, 'createTransport', () => ({ sendMail: async data => { sent = data; } }));
    await payments.deliverEmail(order._id);
    assert.equal(sent.to, order.customerEmail);
    assert.match(sent.text, /\/tab\?token=/); assert.match(sent.text, /\/video\?token=/);
    assert.equal(sent.attachments.length, 1); assert.equal(sent.attachments[0].content.length, 1000);
    assert.ok(updates.at(-1).$set.emailSentAt instanceof Date);
});

test('index upgrade builds the partial unique constraint before removing the old enrollment index', async () => {
    const steps = [];
    await ensureIndexes({ init: async () => { steps.push('build'); }, collection: {
        indexes: async () => [{ name: 'enrollment_1', unique: true, key: { enrollment: 1 } }],
        dropIndex: async name => { steps.push(name); },
    } });
    assert.deepEqual(steps, ['build', 'enrollment_1']);
    assert.ok(Checkout.schema.indexes().some(([keys, options]) => keys.enrollment && options.unique && options.partialFilterExpression));
});
