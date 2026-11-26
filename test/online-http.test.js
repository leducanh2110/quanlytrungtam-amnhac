const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const router = require('../src/modules/enrollments/online.routes.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');

test('HTTP routes enforce buyer authentication, admin permissions and valid ids', async t => {
    mock.method(jwt, 'verify', () => ({ id: 'buyer' }));
    mock.method(User, 'findById', () => ({ select: async () => ({ _id: 'buyer', role: 'student', studentSince: new Date(0), name: 'Buyer' }) }));
    t.after(() => mock.restoreAll());
    const app = express(); app.use(express.json()); app.use('/api/online', router); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}/api/online`;
    const anonymous = await fetch(`${base}/enrollments`);
    assert.equal(anonymous.status, 401);
    const headers = { Authorization: 'Bearer test', 'Content-Type': 'application/json' };
    const nonAdmin = await fetch(`${base}/admin/orders`, { headers });
    assert.equal(nonAdmin.status, 403);
    const invalidId = await fetch(`${base}/enrollments/not-an-id/checkout`, { method: 'POST', headers, body: '{}' });
    assert.equal(invalidId.status, 400);
    assert.equal((await invalidId.json()).message, 'Dữ liệu không hợp lệ!');
});
