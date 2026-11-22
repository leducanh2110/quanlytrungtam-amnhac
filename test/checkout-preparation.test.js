const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const Enrollment = require('../src/modules/enrollments/model.js');
const claims = require('../src/modules/payments/claims.js');
const id = value => value.repeat(24);
afterEach(() => mock.restoreAll());

test('A03: an expired preparation lease cannot steal an enrollment from another invoice', async () => {
    const row = { _id: id('1'), status: 'pending', paymentOrder: id('2'), paymentLockUntil: new Date(0) };
    mock.method(Enrollment, 'updateMany', async (filter, update) => {
        const allowed = filter.$or.some(condition => Object.hasOwn(condition, 'paymentOrder')
            ? condition.paymentOrder === null ? row.paymentOrder == null : String(condition.paymentOrder) === String(row.paymentOrder)
            : row.paymentLockUntil < condition.paymentLockUntil.$lt);
        if (allowed) Object.assign(row, update.$set);
        return { modifiedCount: allowed ? 1 : 0 };
    });
    mock.method(Enrollment, 'countDocuments', async filter => String(row.paymentOrder) === String(filter.paymentOrder) ? 1 : 0);
    assert.equal(await claims.claim([row._id], id('3')), false);
    assert.equal(row.paymentOrder, id('2'));
    assert.equal(await claims.claim([row._id], id('2')), true, 'The original order can resume idempotently');
});
