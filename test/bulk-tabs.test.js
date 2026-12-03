const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const TabProduct = require('../src/modules/tabs/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const Course = require('../src/modules/courses/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const User = require('../src/modules/users/model.js');
const tabs = require('../src/modules/tabs/controller.js');
const cart = require('../src/modules/payments/cart.controller.js');
const payments = require('../src/modules/payments/service.js');
const token = 'a'.repeat(64), buyer = 'b'.repeat(24), courseId = 'c'.repeat(24), orderId = 'd'.repeat(24);
const products = [
    { _id: '1'.repeat(24), title: 'First tab', price: 30000, tabFilename: 'first.pdf', demoVideoUrl: 'https://video.example/first' },
    { _id: '2'.repeat(24), title: 'Second sheet', price: 50000, tabFilename: 'second.pdf', demoVideoUrl: 'https://video.example/second' },
];
const query = value => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, limit() { return this; }, then(a, b) { return Promise.resolve(value).then(a, b); } });
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, set() { return this; }, json(data) { this.data = data; return this; }, download(file, name) { this.file = file; this.filename = name; }, redirect(url) { this.url = url; } });
const next = error => { throw error; };
const request = (body = {}) => ({ get: () => token, body: { productIds: products.map(p => p._id), email: 'buyer@example.test', ...body } });
const bulkOrder = () => ({ _id: orderId, kind: 'digital', amount: 80000, reference: 'GC0123456789ABCDEF0123', status: 'paid', customerEmail: 'buyer@example.test',
    digitalItems: products.map((product, i) => ({ ...product, product: product._id, token: String(i + 1).repeat(64) })),
    lineItems: products.map(product => ({ product: product._id, title: product.title, price: product.price })),
});
const originalEnv = { ...process.env };
beforeEach(() => require('./helpers/payment-journal.cjs').install(mock));
beforeEach(() => mock.method(User, 'updateOne', async () => ({})));
afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; });
const setupPurchase = (available = products) => {
    mock.method(TabProduct, 'find', filter => { assert.equal(filter.active, true); return query(available); });
    mock.method(TabProduct, 'findOne', () => { throw new Error('Bulk checkout must query the whole list'); });
    mock.method(fs, 'existsSync', () => true);
    mock.method(payments, 'paymentConfig', () => ({ bank: 'Fixture', accountNumber: '123456' }));
};
const setupMail = order => {
    process.env.SMTP_HOST = 'fixture'; process.env.SMTP_FROM = 'center@example.test'; process.env.APP_URL = 'https://center.example.test';
    let locked = false, sent = false;
    mock.method(Checkout, 'findOneAndUpdate', filter => {
        assert.equal(filter.status, 'paid'); assert.equal(filter.emailSentAt, null);
        if (order.status !== 'paid' || locked || sent) return query(null); locked = true; return query(order);
    });
    const updates = [];
    mock.method(Checkout, 'updateOne', async (filter, update) => { updates.push(update); if (update.$set.emailSentAt) { sent = true; locked = false; } return { matchedCount: 1 }; });
    mock.method(fs, 'statSync', () => ({ size: 1024 }));
    const read = fs.readFileSync.bind(fs);
    mock.method(fs, 'readFileSync', (file, ...options) => /(?:first|second)\.pdf$/.test(String(file)) ? Buffer.alloc(1024) : read(file, ...options));
    const messages = [];
    mock.method(require('nodemailer'), 'createTransport', () => ({ sendMail: async mail => { messages.push(mail); } }));
    return { messages, updates };
};

test('bulk guest checkout deduplicates tabs and sums trusted prices into one QR without leaking files/tokens', async t => {
    const previousVa = process.env.SEPAY_BIDV_VA;
    t.after(() => { if (previousVa === undefined) delete process.env.SEPAY_BIDV_VA; else process.env.SEPAY_BIDV_VA = previousVa; });
    process.env.SEPAY_BIDV_VA = '96247TESTONLY';
    setupPurchase(); mock.method(Checkout, 'findOne', () => query(null));
    let saved;
    mock.method(Checkout, 'create', async data => { saved = data; return { _id: orderId, status: 'pending', ...data }; });
    const res = response(); await tabs.createOrder(request({ productIds: [products[1]._id, products[0]._id, products[0]._id], amount: 1 }), res, next);
    assert.equal(res.code, 201); assert.equal(saved.amount, 80000); assert.equal(saved.student, undefined); assert.equal(saved.kind, 'digital');
    assert.equal(saved.guestTokenHash, crypto.createHash('sha256').update(token).digest('hex'));
    assert.equal(saved.digitalItems.length, 2); assert.notEqual(saved.digitalItems[0].token, saved.digitalItems[1].token);
    assert.equal(res.data.lineItems.length, 2); assert.match(res.data.qrUrl, /amount=80000/);
    const json = JSON.stringify(res.data);
    for (const value of ['first.pdf', 'second.pdf', 'video.example', saved.digitalItems[0].token, saved.guestTokenHash]) assert.ok(!json.includes(value), value);
});

test('bulk order retries and concurrent insertion reuse the same snapshot; different items or recipient conflict', async () => {
    const order = bulkOrder();
    mock.method(Checkout, 'findOne', () => query(order));
    const create = mock.method(Checkout, 'create', () => assert.fail('Must reuse existing order'));
    let res = response(); await tabs.createOrder(request({ productIds: products.map(p => p._id).reverse() }), res, next);
    assert.equal(res.data._id, orderId); assert.equal(create.mock.callCount(), 0);
    res = response(); await tabs.createOrder(request({ productIds: [products[0]._id] }), res, next); assert.equal(res.code, 409);
    res = response(); await tabs.createOrder(request({ email: 'other@example.test' }), res, next); assert.equal(res.code, 409);
    mock.restoreAll(); setupPurchase(); let reads = 0;
    mock.method(Checkout, 'findOne', () => query(reads++ ? order : null));
    mock.method(Checkout, 'create', () => { throw Object.assign(new Error('duplicate fixture'), { code: 11000 }); });
    res = response(); await tabs.createOrder(request(), res, next); assert.equal(res.data._id, orderId);
});

test('a missing/hidden tab or a missing file prevents the entire checkout before creating an order', async () => {
    setupPurchase([products[0]]); mock.method(Checkout, 'findOne', () => query(null));
    const create = mock.method(Checkout, 'create', () => assert.fail('No partial order'));
    await assert.rejects(tabs.createOrder(request(), response(), next), e => e.status === 404);
    assert.equal(create.mock.callCount(), 0);
    mock.method(TabProduct, 'find', () => query(products)); mock.method(fs, 'existsSync', file => !file.endsWith('second.pdf'));
    await assert.rejects(tabs.createOrder(request(), response(), next), e => e.status === 503);
    assert.equal(create.mock.callCount(), 0);
});

test('free tabs in a bulk order become paid without a bank transfer', async () => {
    setupPurchase(products.map(p => ({ ...p, price: 0 }))); mock.method(Checkout, 'findOne', () => query(null));
    mock.method(Checkout, 'create', async data => ({ _id: orderId, ...data }));
    const res = response(); await tabs.createOrder(request(), res, next);
    assert.equal(res.data.amount, 0); assert.equal(res.data.status, 'paid'); assert.equal(res.data.qrUrl, null);
});

test('one paid bulk order sends one email with every tab attachment and every purchased video, including replayed workers', async () => {
    const order = bulkOrder(), { messages, updates } = setupMail(order);
    await Promise.all([payments.deliverEmail(orderId), payments.deliverEmail(orderId)]); await payments.deliverEmail(orderId);
    assert.equal(messages.length, 1); const mail = messages[0]; assert.equal(mail.to, order.customerEmail); assert.equal(mail.attachments.length, 2);
    for (const item of order.digitalItems) { assert.ok(mail.text.includes(item.title)); assert.ok(mail.text.includes(`item=${item.product}`)); assert.ok(mail.text.includes(item.token)); }
    assert.equal(new Set(mail.attachments.map(a => a.filename)).size, 2); assert.ok(updates.at(-1).$set.emailSentAt);
});

test('large combined deliveries keep a download and video link for every item while limiting total attachments', async () => {
    const order = bulkOrder(), { messages } = setupMail(order);
    mock.method(fs, 'statSync', () => ({ size: 8 * 1024 * 1024 }));
    const read = fs.readFileSync.bind(fs);
    mock.method(fs, 'readFileSync', (file, ...options) => /(?:first|second)\.pdf$/.test(String(file)) ? Buffer.alloc(8 * 1024 * 1024) : read(file, ...options));
    await payments.deliverEmail(orderId); assert.equal(messages.length, 1); assert.equal(messages[0].attachments.length, 1);
    for (const item of order.digitalItems) {
        assert.ok(messages[0].text.includes(`/tab?token=${item.token}&item=${item.product}`));
        assert.ok(messages[0].text.includes(`/video?token=${item.token}&item=${item.product}`));
    }
});

test('a missing purchased attachment sends one email with every protected link and a delivery warning', async () => {
    const order = bulkOrder(), { messages, updates } = setupMail(order);
    mock.method(fs, 'statSync', file => { if (file.endsWith('second.pdf')) throw new Error('fixture missing file'); return { size: 100 }; });
    mock.method(console, 'error', () => {});
    await payments.deliverEmail(orderId); assert.equal(messages.length, 1); assert.ok(updates.at(-1).$set.emailSentAt);
    assert.equal(updates.find(update => update.$set.emailWarnings)?.$set.emailWarnings.length, 1);
    assert.equal(messages[0].attachments.length, 1);
    for (const item of order.digitalItems) assert.ok(messages[0].text.includes(`item=${item.product}`));
});

test('bulk email links choose the matching paid snapshot and cannot expose another item with the same token', async () => {
    const order = bulkOrder(); mock.method(fs, 'existsSync', () => true);
    mock.method(Checkout, 'findOne', filter => {
        assert.equal(filter.status, 'paid');
        const match = filter.digitalItems?.$elemMatch;
        return query(order.digitalItems.some(i => String(i.product) === match?.product && i.token === match?.token) ? order : null);
    });
    for (const item of order.digitalItems) {
        const req = { params: { id: orderId, asset: 'tab' }, query: { token: item.token, item: item.product } };
        const res = response(); await tabs.download(req, res, next); assert.ok(res.file.endsWith(item.tabFilename));
        const video = response(); await tabs.download({ ...req, params: { ...req.params, asset: 'video' } }, video, next); assert.equal(video.url, item.demoVideoUrl);
    }
    const denied = response(); await tabs.download({ params: { id: orderId, asset: 'tab' }, query: { token: order.digitalItems[0].token, item: products[1]._id } }, denied, next);
    assert.equal(denied.code, 404);
});

test('mixed course/tab checkout retains course claims and only discounts course prices', async () => {
    setupPurchase(); const course = { _id: courseId, title: 'Course', price: 100000, onlineFormats: ['self_paced'] };
    mock.method(Course, 'find', async () => [course]);
    mock.method(Enrollment, 'findOneAndUpdate', async (filter, update) => ({ _id: filter._id, ...update.$setOnInsert }));
    mock.method(Checkout, 'findOne', async () => null);
    mock.method(require('../src/modules/payments/coupons.js'), 'quote', async (code, studentId, courses) => {
        assert.deepEqual(courses.map(c => String(c._id)), [courseId]); return { coupon: { _id: buyer, code: 'FREE' }, discount: 100000, finalAmount: 0 };
    });
    mock.method(require('../src/modules/payments/coupon.model.js'), 'findById', async () => ({ usedBy: [{ checkout: orderId }] }));
    const claim = mock.method(require('../src/modules/payments/preparation.js'), 'prepare', async order => {
        assert.equal(order.enrollments.length, 1); order.ready = true; return order;
    });
    let saved; mock.method(Checkout, 'create', async data => { saved = data; return { ...data, _id: orderId, save: async () => {} }; });
    const req = { user: { id: buyer, role: 'student' }, body: { couponCode: 'FREE', items: [{ courseId, format: 'self_paced' }, ...products.map(p => ({ productId: p._id }))] } };
    const res = response(); await cart.checkout(req, res, next);
    assert.equal(saved.amount, 80000); assert.equal(saved.digitalAmount, 80000); assert.equal(saved.originalAmount, 180000); assert.equal(saved.digitalItems.length, 2); assert.equal(saved.lineItems.length, 3); assert.equal(claim.mock.callCount(), 1);
});

test('mixed carts send course codes and all purchased tabs together in a single email', async () => {
    const order = { ...bulkOrder(), kind: 'cart', student: buyer, enrollments: [courseId], lineItems: [{ enrollment: courseId, title: 'Course' }, ...bulkOrder().lineItems] };
    const { messages } = setupMail(order);
    mock.method(Enrollment, 'updateOne', async () => {});
    mock.method(Enrollment, 'find', () => query([{ _id: courseId, status: 'confirmed', accessCode: 'GC-ACCESS-FIXTURE' }]));
    mock.method(User, 'findById', async () => ({ name: 'Buyer', email: 'account@example.test' }));
    await payments.deliverEmail(orderId); assert.equal(messages.length, 1); assert.equal(messages[0].to, 'account@example.test');
    assert.ok(messages[0].text.includes('GC-ACCESS-FIXTURE')); assert.equal(messages[0].attachments.length, 2);
    for (const item of order.digitalItems) assert.ok(messages[0].text.includes(item.title));
});

test('SePay confirms the exact bulk total once; repeated webhooks and worker runs do not send one email per product', async () => {
    process.env.SEPAY_WEBHOOK_API_KEY = 'fixture-key';
    process.env.SEPAY_BIDV_VA = '96247TESTONLY';
    const order = { ...bulkOrder(), status: 'pending', accountNumber: '123456' };
    const { messages } = setupMail(order);
    mock.method(Checkout, 'findOne', () => query(order));
    const acquireEmail = Checkout.findOneAndUpdate;
    let confirmations = 0;
    mock.method(Checkout, 'findOneAndUpdate', (filter, update) => {
        if (filter.status !== 'pending') return acquireEmail(filter, update);
        if (order.status !== 'pending') return query(null);
        confirmations++; Object.assign(order, update.$set); return query(order);
    });
    const payload = { id: 1234, transferType: 'in', transferAmount: order.amount, accountNumber: 'linked-account-fixture', gateway: 'BIDV', subAccount: '96247TESTONLY', content: order.reference };
    const webhook = async body => { const res = response(); await require('../src/modules/enrollments/online.controller.js').webhook({ get: () => 'Apikey fixture-key', body }, res, next); assert.deepEqual(res.data, { success: true }); };
    await webhook({ ...payload, id: 1233, transferAmount: 30000 }); await payments.deliverEmail(orderId);
    assert.equal(order.status, 'pending'); assert.equal(messages.length, 0);
    await webhook(payload); await webhook(payload); assert.equal(confirmations, 1);
    await payments.deliverEmail(orderId); await payments.deliverEmail(orderId);
    assert.equal(messages.length, 1); assert.equal(messages[0].attachments.length, 2); assert.equal(order.status, 'paid');
});

test('HTTP bulk guest checkout validates its item list, stays anonymous and returns a single complete order', async t => {
    setupPurchase(); mock.method(Checkout, 'findOne', () => query(null)); mock.method(Checkout, 'create', async data => ({ _id: orderId, status: 'pending', ...data }));
    const app = express(); app.use(express.json()); app.use('/api/tabs', require('../src/modules/tabs/routes.js')); app.use(require('../src/middlewares/errorHandler.js').errorHandler);
    const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const post = body => fetch(`http://127.0.0.1:${server.address().port}/api/tabs/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Order-Token': token }, body: JSON.stringify(body) });
    for (const productIds of [[], ['invalid'], Array(31).fill(products[0]._id)]) assert.equal((await post({ productIds, email: 'buyer@example.test' })).status, 400);
    const res = await post(request().body); assert.equal(res.status, 201); assert.equal((await res.json()).lineItems.length, 2);
});

test('mixed cart storage preserves old course choices, distinguishes equal course/tab IDs, deduplicates and caps the basket', async () => {
    const { parseCart, cartItemKey } = await import('../frontend/src/features/cart/cartItems.js');
    const items = parseCart(JSON.stringify([{ courseId, title: 'Legacy course', price: 100000, format: 'self_paced' },
        { type: 'tab', productId: courseId, title: 'Tab', price: 30000 }, { type: 'tab', productId: courseId.toUpperCase(), price: -1 },
        { courseId: buyer, title: 'Legacy unselected course', price: 50000 }, { productId: 'invalid', type: 'tab' }]));
    assert.equal(items.length, 3); assert.equal(new Set(items.map(cartItemKey)).size, 3);
    assert.equal(items[0].format, 'self_paced'); assert.equal(items[1].type, 'tab'); assert.equal(items[2].format, '');
    assert.equal(parseCart('not json').length, 0);
    assert.equal(parseCart(JSON.stringify(Array.from({ length: 31 }, (_, i) => ({ type: 'tab', productId: i.toString(16).padStart(24, '0') })))).length, 30);
    assert.equal(Checkout.schema.path('digitalItems').options.select, false);
});
