const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const { makePlan } = require('../scripts/maintenance/repair-order-owner.cjs');
const a = '1'.repeat(24), b = '2'.repeat(24), old = '3'.repeat(24), target = '4'.repeat(24), course = '5'.repeat(24), orderId = '6'.repeat(24);
const query = data => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, then(resolve, reject) { return Promise.resolve(data).then(resolve, reject); } });
afterEach(() => mock.restoreAll());

test('an empty buyer cannot see another buyers paid order, even with forged query parameters', async t => {
    mock.method(jwt, 'verify', token => ({ id: token === 'buyer' ? b : a }));
    mock.method(User, 'findById', id => query({ _id: id, role: 'student', studentSince: new Date(0), name: 'Student' }));
    const rows = [{ _id: orderId, student: b, kind: 'cart', reference: 'GC' + 'A'.repeat(20), amount: 1000, status: 'paid', lineItems: [{ title: 'Private purchase', price: 1000, course }], enrollments: [target] }];
    const own = filter => { assert.ok([a, b].includes(String(filter.student)), 'A signed-in owner filter is mandatory'); return rows.filter(row => row.student === String(filter.student)); };
    mock.method(Checkout, 'countDocuments', async filter => own(filter).length);
    mock.method(Checkout, 'find', filter => query(own(filter.$and?.[0] || filter)));
    const app = express(); app.use('/api/orders', require('../src/modules/payments/order.routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const request = (token, extra = '') => fetch(`http://127.0.0.1:${server.address().port}/api/orders/my${extra}`, { headers: { Authorization: `Bearer ${token}` } });
    for (const extra of ['', `?student=${b}`, `?userId=${b}&studentId=${b}`, '?status=paid&page=1&limit=100']) {
        const response = await request('empty', extra); assert.equal(response.status, 200);
        const data = await response.json(); assert.equal(data.total, 0); assert.deepEqual(data.orders, []); assert.equal(JSON.stringify(data).includes('Private purchase'), false);
    }
    const response = await request('buyer'); const data = await response.json(); assert.equal(data.total, 1); assert.equal(data.orders[0]._id, orderId);
});

test('ownership correction reuses the real buyers active enrollment without modifying payment or progress', () => {
    const order = { _id: orderId, student: a, kind: 'cart', status: 'paid', amount: 1000, reference: 'GC' + 'B'.repeat(20), transactionId: 'bank-transaction', enrollments: [old], lineItems: [{ enrollment: old, course, title: 'Guitar', price: 1000 }] };
    const source = { _id: old, student: a, course, enrollmentType: 'online_self_paced', status: 'confirmed', paymentOrder: orderId };
    const destination = { _id: target, student: b, course, enrollmentType: 'online_self_paced', status: 'confirmed', activatedAt: new Date(), completedLessons: ['lesson-1'] };
    const before = JSON.stringify({ order, source, destination });
    const plan = makePlan(order, source, destination, a, b);
    assert.deepEqual(Object.keys(plan).sort(), ['enrollments', 'lineItems', 'student']);
    assert.equal(plan.student, b); assert.deepEqual(plan.enrollments, [target]); assert.equal(plan.lineItems[0].price, 1000); assert.equal(plan.lineItems[0].enrollment, target);
    assert.equal(JSON.stringify({ order, source, destination }), before);
    for (const invalid of [{ student: a }, { course: a }, { activatedAt: null }, { status: 'pending' }, { enrollmentType: 'offline_class' }]) {
        assert.throws(() => makePlan(order, source, { ...destination, ...invalid }, a, b));
    }
    assert.throws(() => makePlan({ ...order, student: b }, source, destination, a, b));
    assert.throws(() => makePlan({ ...order, kind: 'tuition' }, source, destination, a, b));
    assert.throws(() => makePlan(order, { ...source, classId: a }, destination, a, b));
});
