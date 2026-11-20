const { test, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('fs');
const TabProduct = require('../src/modules/tabs/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const payments = require('../src/modules/payments/service.js');
const router = require('../src/modules/tabs/routes.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');

test('HTTP guest purchase needs only email and an anonymous token, while admin remains protected', async t => {
    const productId = '0123456789abcdef01234567';
    const item = { _id: productId, title: 'Guitar tab', category: 'tab', price: 70000,
        tabFilename: 'private.pdf', demoVideoUrl: 'https://video.example/demo' };
    mock.method(TabProduct, 'findOne', () => ({ select: async () => item }));
    mock.method(Checkout, 'findOne', () => ({ select: async () => null }));
    mock.method(Checkout, 'create', async data => ({ _id: 'abcdef0123456789abcdef01', status: 'pending', ...data }));
    mock.method(payments, 'paymentConfig', () => ({ bank: 'Bank', accountNumber: '012345' }));
    mock.method(fs, 'existsSync', () => true);
    t.after(() => mock.restoreAll());
    const app = express(); app.use(express.json()); app.use('/api/tabs', router); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}/api/tabs`;
    const headers = { 'Content-Type': 'application/json', 'X-Order-Token': 'a'.repeat(64) };
    const invalid = await fetch(`${base}/orders`, { method: 'POST', headers, body: JSON.stringify({ productId, email: 'not-email' }) });
    assert.equal(invalid.status, 400);
    const bought = await fetch(`${base}/orders`, { method: 'POST', headers, body: JSON.stringify({ productId, email: 'guest@example.com', amount: 1 }) });
    assert.equal(bought.status, 201);
    const data = await bought.json();
    assert.equal(data.amount, 70000); assert.equal(data.customerEmail, 'guest@example.com');
    assert.equal(data.digitalDelivery, undefined); assert.equal(data.tabFilename, undefined);
    assert.equal(data.demoVideoUrl, undefined); assert.equal(data.guestTokenHash, undefined);
    const admin = await fetch(`${base}/admin/products`);
    assert.equal(admin.status, 401);
    const leaked = await fetch(`${base}/orders/abcdef0123456789abcdef01`);
    assert.equal(leaked.status, 404);
});
