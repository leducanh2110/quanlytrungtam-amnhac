const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('fs/promises');
const mongoose = require('mongoose');
const User = require('../src/modules/users/model.js');
const Course = require('../src/modules/courses/model.js');
const Coupon = require('../src/modules/payments/coupon.model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const TabProduct = require('../src/modules/tabs/model.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const buyer = '0123456789abcdef01234567', courseId = 'abcdef0123456789abcdef01';
const query = value => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });
afterEach(() => mock.restoreAll());

async function serve(t) {
    mock.method(jwt, 'verify', role => ({ id: role === 'student' ? buyer : role }));
    mock.method(User, 'findById', id => query({ _id: id, studentSince: new Date(0), name: 'Student', role: id === buyer ? 'student' : id, email: 'student@example.com', avatar: '' }));
    const app = express(); app.use(express.json());
    const routes = { coupon: require('../src/modules/payments/coupon.routes.js'), progress: require('../src/modules/lectures/progress.routes.js'),
        cart: require('../src/modules/payments/cart.routes.js'), order: require('../src/modules/payments/order.routes.js'), auth: require('../src/modules/auth/routes.js'),
        seo: require('../src/modules/seo/routes.js'), tab: require('../src/modules/tabs/routes.js') };
    for (const [path, file] of [['coupons', 'coupon'], ['progress', 'progress'], ['cart', 'cart'], ['orders', 'order'], ['auth', 'auth'], ['seo', 'seo'], ['tabs', 'tab']]) {
        app.use(`/api/${path}`, routes[file]);
    }
    app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => server.close(resolve)));
    return (path, { role, method = 'GET', body, headers = {} } = {}) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
        method, headers: { ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(role ? { Authorization: `Bearer ${role}` } : {}), ...headers },
        ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }),
    });
}

test('all new private APIs enforce authentication and student/admin roles', async t => {
    const request = await serve(t);
    for (const [path, method] of [['/coupons', 'GET'], ['/coupons/validate', 'POST'], ['/cart/checkout', 'POST'], ['/progress', 'GET'], ['/orders/my', 'GET'], ['/auth/profile', 'GET'], ['/auth/avatar', 'POST']]) {
        assert.equal((await request(path, { method })).status, 401, path);
    }
    for (const [path, method] of [['/coupons/validate', 'POST'], ['/cart/checkout', 'POST'], ['/progress', 'GET'], ['/orders/my', 'GET']]) {
        assert.equal((await request(path, { method, role: 'teacher', body: method === 'POST' ? {} : undefined })).status, 403, path);
        assert.equal((await request(path, { method, role: 'admin', body: method === 'POST' ? {} : undefined })).status, 403, path);
    }
    assert.equal((await request('/coupons', { role: 'student', studentSince: new Date(0) })).status, 403);
});

test('new APIs reject invalid ids, prices, date ranges and pagination before database work', async t => {
    const request = await serve(t);
    for (const [path, method, body] of [
        ['/cart/checkout', 'POST', { items: [] }], ['/cart/checkout', 'POST', { items: [{ courseId: 'bad' }] }],
        ['/coupons/validate', 'POST', { code: 'TEST', courseId: ['bad'] }],
        ['/progress/not-an-id/complete', 'POST', { lessonId: courseId }],
        [`/progress/${courseId}/complete`, 'POST', { lessonId: 'bad' }],
        ['/auth/profile', 'PUT', { name: 'x' }], ['/auth/profile', 'PUT', { phoneNumber: '123' }],
        ['/orders/my?limit=1000', 'GET'], ['/orders/my?page=-1', 'GET'], ['/orders/my?status=refunded', 'GET'],
        ['/orders/my?from=2026-02-30', 'GET'], ['/orders/my?from=2026-11-15&to=2026-11-14', 'GET'],
    ]) assert.equal((await request(path, { role: 'student', studentSince: new Date(0), method, body })).status, 400, path);
});

test('cart checkout rejects missing or unsupported study formats before accessing the database', async t => {
    const find = mock.method(Checkout, 'findOne', () => { throw new Error('Must reject before querying'); });
    const request = await serve(t);
    for (const format of [undefined, '', 'group', 'one_to_one', 'offline_class', ['self_paced']]) {
        const result = await request('/cart/checkout', { method: 'POST', role: 'student', studentSince: new Date(0), body: { items: [{ courseId, format }] } });
        assert.equal(result.status, 400);
        const body = await result.json();
        assert.ok(body.errors.some(error => error.field === 'items[0].format'));
    }
    assert.equal(find.mock.callCount(), 0);
});

test('coupon preview derives the price from the database and has no usage side effects', async t => {
    mock.method(Course, 'find', () => query([{ _id: courseId, price: 200000 }]));
    mock.method(Coupon, 'findOne', async () => new Coupon({ code: 'GUITAR20', discountType: 'percentage', discountValue: 20 }));
    const reserve = mock.method(Coupon, 'findOneAndUpdate', () => { throw new Error('Preview must not consume a coupon'); });
    const request = await serve(t);
    const result = await request('/coupons/validate', { role: 'student', studentSince: new Date(0), method: 'POST', body: { code: 'guitar20', courseId, amount: 1 } });
    assert.equal(result.status, 200); const data = await result.json();
    assert.equal(data.originalAmount, 200000); assert.equal(data.discount, 40000); assert.equal(data.finalAmount, 160000);
    assert.equal(reserve.mock.callCount(), 0);
});

test('coupon administration validates full documents and prevents usage counter tampering', async t => {
    let current;
    mock.method(Coupon, 'create', async data => { current = new Coupon(data); await current.validate(); return current; });
    mock.method(Coupon, 'findById', async () => current);
    mock.method(Coupon.prototype, 'save', async function () { await this.validate(); return this; });
    const request = await serve(t);
    const invalid = await request('/coupons', { role: 'admin', method: 'POST', body: { code: 'GUITAR', discountType: 'percentage', discountValue: 101 } });
    assert.equal(invalid.status, 400);
    const result = await request('/coupons', { role: 'admin', method: 'POST', body: { code: 'GUITAR', discountType: 'percentage', discountValue: 20, usedCount: 1000, usedBy: [{ user: buyer }] } });
    assert.equal(result.status, 201); const data = await result.json(); assert.equal(data.usedCount, 0); assert.deepEqual(data.usedBy, []);
    const toggled = await request(`/coupons/${data._id}`, { role: 'admin', method: 'PUT', body: { isActive: false } });
    assert.equal(toggled.status, 200); assert.equal((await toggled.json()).isActive, false);
});

test('avatar endpoint rejects unsupported types, fake image content and files over 2MB', async t => {
    const request = await serve(t);
    for (const [type, size, filename] of [['image/svg+xml', 20, 'test.svg'], ['image/png', 20, 'fake.png'], ['image/jpeg', 2 * 1024 * 1024 + 1, 'large.jpg']]) {
        const data = new FormData(); data.append('avatar', new Blob([new Uint8Array(size)], { type }), filename);
        const result = await request('/auth/avatar', { role: 'student', studentSince: new Date(0), method: 'POST', body: data });
        assert.equal(result.status, 400, filename);
    }
});

test('valid avatar uploads use a generated safe filename and update the user', async t => {
    let savedPath;
    mock.method(fs, 'mkdir', async () => {});
    mock.method(fs, 'writeFile', async location => {
        assert.equal(require('node:path').dirname(location), require('../src/config/paths.js').uploads + require('node:path').sep + 'avatars');
        savedPath = location;
    });
    const removed = mock.method(fs, 'unlink', async () => {});
    mock.method(User, 'findByIdAndUpdate', async (id, update) => ({ _id: id, name: 'Student', email: 'student@example.com', role: 'student', studentSince: new Date(0), ...update.$set }));
    const request = await serve(t);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5iMAAAAASUVORK5CYII=', 'base64');
    const data = new FormData(); data.append('avatar', new Blob([png], { type: 'image/png' }), '../../outside.png');
    const result = await request('/auth/avatar', { role: 'student', studentSince: new Date(0), method: 'POST', body: data });
    assert.equal(result.status, 200); const body = await result.json();
    assert.match(body.avatar, /^\/uploads\/avatars\/[a-f0-9-]{36}\.png$/);
    assert.ok(savedPath.replaceAll('\\', '/').includes('/uploads/avatars/'));
    assert.equal(body.user.id, buyer); assert.equal(body.user.password, undefined); assert.equal(removed.mock.callCount(), 0);
});

test('authenticated tab purchases attach the buyer while preserving guest token delivery', async t => {
    const product = { _id: courseId, title: 'Tab', price: 50000, tabFilename: 'song.pdf', demoVideoUrl: 'https://example.com/demo' };
    mock.method(TabProduct, 'findOne', () => query(product));
    mock.method(Checkout, 'findOne', () => query(null));
    mock.method(require('fs'), 'existsSync', () => true);
    mock.method(require('../src/modules/payments/service.js'), 'paymentConfig', () => ({ bank: 'Test', accountNumber: '123' }));
    let saved;
    mock.method(Checkout, 'create', async data => { saved = data; return { _id: new mongoose.Types.ObjectId(), status: 'pending', ...data }; });
    const request = await serve(t);
    const result = await request('/tabs/orders', { role: 'student', studentSince: new Date(0), method: 'POST', headers: { 'X-Order-Token': 'a'.repeat(64) }, body: { productId: courseId, email: 'recipient@example.com' } });
    assert.equal(result.status, 201); assert.equal(saved.student, buyer); assert.ok(saved.guestTokenHash);
    const data = await result.json(); assert.equal(data.digitalDelivery, undefined); assert.equal(data.customerEmail, 'recipient@example.com');
});

test('sitemap returns public friendly course URLs', async t => {
    const old = process.env.APP_URL; process.env.APP_URL = 'https://guitar.example';
    t.after(() => { if (old === undefined) delete process.env.APP_URL; else process.env.APP_URL = old; });
    mock.method(Course, 'find', () => query([{ _id: courseId, slug: 'guitar-co-ban', updatedAt: new Date('2026-11-15') }]));
    const request = await serve(t);
    const result = await request('/seo/sitemap'); assert.equal(result.status, 200);
    assert.equal((await result.json())[0].url, 'https://guitar.example/courses/guitar-co-ban');
});
