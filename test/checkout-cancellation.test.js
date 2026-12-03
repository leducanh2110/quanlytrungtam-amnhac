const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const Checkout = require('../src/modules/payments/checkout.model.js');
const payments = require('../src/modules/payments/service.js');
const transactions = require('../src/modules/payments/transactions.js');
const query = value => ({ select() { return this; }, then(a, b) { return Promise.resolve(value).then(a, b); } });
afterEach(() => mock.restoreAll());

test('P05: late transfers are journaled for review without paying, granting access or emailing', async () => {
    const events = require('./helpers/payment-journal.cjs').install(mock);
    for (const [index, kind] of ['course', 'cart', 'digital'].entries()) {
        const order = { _id: `${index + 1}`.repeat(24), kind, ready: true, amount: 1000, status: 'pending',
            accountNumber: 'fixture-account', reference: `GC${String(index + 1).repeat(20)}`, expiresAt: new Date(Date.now() - 1),
            enrollments: [], cancellationCleanedAt: new Date() };
        mock.method(Checkout, 'findOne', () => query(order));
        mock.method(Checkout, 'findById', () => query(order));
        mock.method(Checkout, 'findOneAndUpdate', (filter, update) => { Object.assign(order, update.$set); return query(order); });
        const fulfill = mock.method(payments, 'fulfill', async () => {});
        await transactions.receive({ id: index + 1, transferAmount: 1000, transferType: 'in', accountNumber: 'fixture-account', content: order.reference });
        assert.equal(order.status, 'cancelled', kind); assert.equal(fulfill.mock.callCount(), 0, kind);
        assert.equal(events.get(String(index + 1)).state, 'review'); assert.equal(events.get(String(index + 1)).reason, 'ORDER_CANCELLED');
    }
});

test('P05: cancellation is a supported terminal state and never returns a payable QR', async () => {
    const order = new Checkout({ kind: 'digital', reference: 'GC' + 'A'.repeat(20), bank: 'fixture', accountNumber: 'fixture', amount: 1000, status: 'cancelled', cancelledAt: new Date() });
    await order.validate();
    assert.equal(payments.serializeCheckout(order).paymentState, 'cancelled');
    assert.equal(payments.serializeCheckout(order).qrUrl, null);
});

test('a transfer for a retired order is kept for review without changing the order or granting access', async () => {
    const events = require('./helpers/payment-journal.cjs').install(mock);
    const order = { _id: '1'.repeat(24), kind: 'group_tuition', status: 'pending', amount: 1000,
        accountNumber: 'fixture-account', reference: `GC${'A'.repeat(20)}` };
    mock.method(Checkout, 'findOne', () => query(order));
    mock.method(Checkout, 'findOneAndUpdate', () => assert.fail('Retired orders must remain untouched'));
    mock.method(payments, 'fulfill', () => assert.fail('Retired orders must not grant access'));
    await transactions.receive({ id: 91, transferAmount: 1000, transferType: 'in', accountNumber: order.accountNumber, content: order.reference });
    assert.equal(events.get('91').reason, 'RETIRED_ORDER');
    assert.equal(events.get('91').checkout, order._id);
    assert.equal(payments.serializeCheckout(order).qrUrl, null);
});
