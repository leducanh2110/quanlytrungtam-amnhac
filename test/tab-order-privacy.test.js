const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const crypto = require('node:crypto');
const Checkout = require('../src/modules/payments/checkout.model.js');
const User = require('../src/modules/users/model.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const a = '1'.repeat(24), b = '2'.repeat(24), ownedId = '3'.repeat(24), guestId = '4'.repeat(24), product = '5'.repeat(24);
const ownedToken = 'a'.repeat(64), guestToken = 'b'.repeat(64);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const query = value => ({ select() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });
afterEach(() => mock.restoreAll());

async function setup(t) {
    const orders = [
        { _id: ownedId, student: a, guestTokenHash: hash(ownedToken), customerEmail: 'private-a@example.test' },
        { _id: guestId, guestTokenHash: hash(guestToken), customerEmail: 'guest@example.test' },
    ].map(order => ({ ...order, kind: 'digital', status: 'paid', amount: 1000, reference: 'GC' + 'C'.repeat(20),
        digitalDelivery: { title: 'Private sheet', token: 'c'.repeat(64), tabFilename: 'fixture.pdf', demoVideoUrl: 'https://example.test/demo' },
        product,
    }));
    const matches = (row, filter) => Object.entries(filter).every(([key, value]) => key === '$or'
        ? value.some(part => matches(row, part)) : value === null ? row[key] == null
            : typeof value === 'object' && value?.$ne !== undefined ? row[key] !== value.$ne : String(row[key]) === String(value));
    mock.method(require('jsonwebtoken'), 'verify', token => {
        if (!['A', 'B'].includes(token)) throw new Error('Invalid fixture token');
        return { id: token === 'A' ? a : b };
    });
    mock.method(User, 'findById', id => query({ _id: id, name: 'Fixture', role: 'student', studentSince: new Date(0) }));
    mock.method(Checkout, 'findOne', filter => query(orders.find(row => matches(row, filter)) || null));
    const updates = mock.method(Checkout, 'updateOne', async () => ({ matchedCount: 1 }));
    const app = express(); app.use(express.json());
    app.use('/api/tabs', require('../src/modules/tabs/routes.js'));
    app.use('/api/checkouts', require('../src/modules/payments/checkout.routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    return { orders, updates, request: (path, { account, token, method = 'GET', body } = {}) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
        method, headers: { ...(account ? { Authorization: `Bearer ${account}` } : {}), ...(token ? { 'X-Order-Token': token } : {}),
            ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
    }) };
}

test('another account and a logged-out browser cannot read an account purchase using its leftover browser token', async t => {
    const { request } = await setup(t);
    for (const options of [{ account: 'B', token: ownedToken }, { token: ownedToken }, { account: 'B' }, {}]) {
        const response = await request(`/tabs/orders/${ownedId}`, options);
        assert.equal(response.status, 404);
        assert.equal((await response.text()).includes('private-a@example.test'), false);
    }
});

test('the actual account owner can read an order without relying on a token retained by this browser', async t => {
    const { request } = await setup(t);
    const response = await request(`/tabs/orders/${ownedId}`, { account: 'A' });
    assert.equal(response.status, 200); assert.equal((await response.json()).customerEmail, 'private-a@example.test');
});

test('anonymous purchases still use their capability token; an invalid or different account never falls back to it', async t => {
    const { request } = await setup(t);
    assert.equal((await request(`/tabs/orders/${guestId}`, { token: guestToken })).status, 200);
    assert.equal((await request(`/tabs/orders/${guestId}`, { token: ownedToken })).status, 404);
    assert.equal((await request(`/tabs/orders/${guestId}`, { account: 'B', token: guestToken })).status, 404);
    assert.equal((await request(`/tabs/orders/${guestId}`, { account: 'INVALID', token: guestToken })).status, 401);
});

test('leftover tokens cannot resend or renew another accounts order', async t => {
    const { request, updates } = await setup(t);
    for (const options of [{ account: 'B', token: ownedToken }, { token: ownedToken }]) {
        for (const path of [`/tabs/orders/${ownedId}/resend`, `/checkouts/${ownedId}/renew`]) {
            assert.equal((await request(path, { ...options, method: 'POST' })).status, 404);
        }
    }
    assert.equal(updates.mock.callCount(), 0);
    assert.equal((await request(`/tabs/orders/${ownedId}/resend`, { account: 'A', method: 'POST' })).status, 200);
});

test('idempotency tokens cannot transfer an existing purchase to another account or expose its customer data', async t => {
    const { request } = await setup(t);
    const create = mock.method(Checkout, 'create', () => assert.fail('The existing order must not be recreated'));
    for (const account of ['B', undefined]) {
        const response = await request('/tabs/orders', { account, token: ownedToken, method: 'POST',
            body: { productId: product, email: 'private-a@example.test' } });
        assert.equal(response.status, 404); assert.equal((await response.text()).includes('Private sheet'), false);
    }
    assert.equal(create.mock.callCount(), 0);
});

test('a signed-in teacher purchase is bound to the authenticated account, independent of the delivery email', async t => {
    const { request } = await setup(t);
    mock.method(User, 'findById', id => query({ _id: id, role: 'teacher', name: 'Teacher' }));
    mock.method(require('../src/modules/tabs/model.js'), 'findOne', () => query({ _id: product, title: 'Sheet', price: 1000,
        tabFilename: 'fixture.pdf', demoVideoUrl: 'https://example.test/demo' }));
    mock.method(require('node:fs'), 'existsSync', () => true);
    mock.method(require('../src/modules/payments/service.js'), 'paymentConfig', () => ({ bank: 'Fixture', accountNumber: '123456' }));
    let saved;
    mock.method(Checkout, 'create', async data => { saved = data; return { _id: '6'.repeat(24), ...data }; });
    const response = await request('/tabs/orders', { account: 'B', token: 'd'.repeat(64), method: 'POST',
        body: { productId: product, email: 'delivery@example.test', student: a } });
    assert.equal(response.status, 201); assert.equal(saved.student, b); assert.equal(saved.customerEmail, 'delivery@example.test');
});
