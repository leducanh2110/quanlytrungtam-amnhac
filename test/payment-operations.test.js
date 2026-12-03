const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Transaction = require('../src/modules/payments/transaction.model.js');
const State = require('../src/modules/payments/reconciliation.model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const payments = require('../src/modules/payments/service.js');
const originalEnv = { ...process.env };
afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; });
const query = value => ({ select() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, populate() { return this; }, lean: async () => value });
async function serve(t) {
    process.env.NODE_ENV = 'production';
    mock.method(jwt, 'verify', value => ({ id: value }));
    mock.method(User, 'findById', role => ({ select: async () => ({ _id: '1'.repeat(24), role, studentSince: new Date(0) }) }));
    const app = express(); app.use(express.json());
    app.use('/api/payment-operations', require('../src/modules/payments/operations.routes.js'));
    app.use('/api/online', require('../src/modules/enrollments/online.routes.js'));
    app.use(require('../src/middlewares/errorHandler.js').errorHandler);
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    return async (url, role, body, extra = {}) => fetch(`http://127.0.0.1:${server.address().port}/api${url}`, {
        method: body ? 'POST' : 'GET', headers: { ...(role ? { Authorization: `Bearer ${role}` } : {}), 'content-type': 'application/json', ...extra },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
}

test('payment operations are admin-only before journal, email or reconciliation database access', async t => {
    const request = await serve(t);
    const read = mock.method(Transaction, 'find', () => assert.fail('Denied user cannot read the bank journal'));
    for (const role of [null, 'student', 'teacher']) {
        for (const [url, body] of [['/payment-operations', null], ['/payment-operations/123/retry', {}],
            ['/payment-operations/sync', {}], [`/payment-operations/emails/${'2'.repeat(24)}/resend`, {}]]) {
            assert.equal((await request(url, role, body)).status, role ? 403 : 401);
        }
    }
    assert.equal(read.mock.callCount(), 0);
});

test('scheduler needs its independent secret and only invokes the shared bounded maintenance entry point', async t => {
    const request = await serve(t);
    process.env.JOBS_API_KEY = 'fixture-job-key-'.repeat(3);
    const run = mock.method(payments, 'runMaintenance', async () => ({ completed: true }));
    assert.equal((await request('/payment-operations/jobs', null, {})).status, 401);
    assert.equal((await request('/payment-operations/jobs', null, {}, { 'X-Job-Key': 'wrong' })).status, 401);
    assert.equal(run.mock.callCount(), 0);
    const response = await request('/payment-operations/jobs', null, {}, { 'X-Job-Key': process.env.JOBS_API_KEY });
    assert.equal(response.status, 200); assert.equal(run.mock.callCount(), 1);
    delete process.env.JOBS_API_KEY;
    assert.equal((await request('/payment-operations/jobs', null, {}, { 'X-Job-Key': 'fixture-job-key-'.repeat(3) })).status, 401);
});

test('admin journal validates filters and returns only safe fields; disabled reconciliation never calls SePay', async t => {
    const request = await serve(t); process.env.SEPAY_RECONCILIATION_ENABLED = 'false';
    mock.method(Transaction, 'find', () => query([])); mock.method(Transaction, 'countDocuments', async () => 0);
    mock.method(State, 'findById', () => query(null)); mock.method(Checkout, 'find', () => query([]));
    mock.method(Checkout, 'aggregate', async () => []);
    const journal = await request('/payment-operations', 'admin');
    assert.equal(journal.status, 200); assert.deepEqual((await journal.json()).items, []);
    assert.equal((await request('/payment-operations?state=invalid', 'admin')).status, 400);
    assert.equal((await request('/payment-operations?reference=wrong', 'admin')).status, 400);
    assert.equal((await request('/payment-operations?page=0', 'admin')).status, 400);
    const network = global.fetch;
    mock.method(global, 'fetch', (url, options) => { assert.match(String(url), /^http:\/\/127\.0\.0\.1:/); return network(url, options); });
    const sync = require('../src/modules/payments/reconciliation.js');
    assert.deepEqual(await sync.sync(), { enabled: false });
    assert.equal((await request('/payment-operations/sync', 'admin', {})).status, 503);
});

test('SePay journal persistence errors return a retryable safe response; bad keys never reach persistence', async t => {
    const request = await serve(t); process.env.SEPAY_WEBHOOK_API_KEY = 'fixture-sepay-key';
    const persist = mock.method(require('../src/modules/payments/transactions.js'), 'receive', async () => { throw new Error('private database credential must not escape'); });
    assert.equal((await request('/online/webhook/sepay', null, { id: 1 }, { Authorization: 'Apikey wrong' })).status, 401);
    assert.equal(persist.mock.callCount(), 0);
    const response = await request('/online/webhook/sepay', null, { id: 1 }, { Authorization: 'Apikey fixture-sepay-key' });
    assert.equal(response.status, 503); assert.ok(!JSON.stringify(await response.json()).includes('private database credential'));
});
