const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/modules/users/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const roles = require('../src/modules/users/roles.js');
afterEach(() => mock.restoreAll());

test('an unpaid newly registered account has the distinct guest role', () => {
    assert.equal(new User({ name: 'Buyer', email: 'buyer@example.test', password: 'fixture' }).role, 'guest');
});

test('legacy unpaid students become guests in server responses while paid customers become students', async () => {
    let paid = false;
    mock.method(Checkout, 'exists', async filter => {
        assert.equal(filter.student, 'buyer'); assert.equal(filter.status, 'paid');
        assert.deepEqual(filter.$or.map(item => item.kind), ['course', 'cart', 'tuition']);
        return paid ? { _id: 'payment' } : null;
    });
    const legacy = { _id: 'buyer', role: 'student' };
    assert.equal(await roles.resolve(legacy), 'guest');
    paid = true;
    assert.equal(await roles.resolve(legacy), 'student');
    assert.equal(await roles.resolve({ ...legacy, role: 'guest' }), 'student');
    assert.equal(legacy.role, 'student', 'read-side resolution does not rewrite old records');
});

test('staff roles are preserved and confirmed student markers avoid ledger queries', async () => {
    mock.method(Checkout, 'exists', () => { throw new Error('No lookup needed'); });
    for (const role of ['teacher', 'admin']) assert.equal(await roles.resolve({ role }), role);
    assert.equal(await roles.resolve({ role: 'student', studentSince: new Date() }), 'student');
    assert.equal(await roles.resolve({ role: 'unexpected' }), 'guest');
});

test('customer lists resolve payment roles in one batch without promoting pending registrations', async () => {
    const distinct = mock.method(Checkout, 'distinct', async (field, filter) => {
        assert.equal(field, 'student'); assert.deepEqual(filter.student.$in, ['pending', 'paid', 'tab-buyer']);
        return ['paid'];
    });
    const rows = await roles.resolveMany([
        { _id: 'pending', role: 'student' }, { _id: 'paid', role: 'guest' }, { _id: 'tab-buyer', role: 'guest' },
        { _id: 'teacher', role: 'teacher' }, { _id: 'admin', role: 'admin' },
    ]);
    assert.deepEqual(rows.map(row => row.role), ['guest', 'student', 'guest', 'teacher', 'admin']);
    assert.equal(distinct.mock.callCount(), 1);
});

test('guests can shop and pay their own first tuition invoice but cannot enter student-only APIs', () => {
    const middleware = require('../src/modules/auth/middleware.js');
    const res = { status(value) { this.code = value; return this; }, json(value) { this.data = value; } };
    let entered = false;
    middleware.customerOnly({ user: { role: 'guest' } }, res, () => { entered = true; });
    assert.equal(entered, true);
    entered = false;
    middleware.studentOnly({ user: { role: 'guest' } }, res, () => { entered = true; });
    assert.equal(res.code, 403); assert.equal(entered, false);
});

test('guests cannot bypass course, enrollment or class authorization as non-students', async () => {
    const access = require('../src/modules/tuition/access.js');
    const res = { status(value) { this.code = value; return this; }, json(value) { this.data = value; } };
    const req = { user: { role: 'guest', id: 'buyer' } };
    for (const method of ['courseAccess', 'classAccess', 'enrollmentAccess']) {
        assert.equal(await access[method](req, res, {}), false);
        assert.equal(res.code, 403); assert.equal(res.data.code, 'PAYMENT_REQUIRED');
    }
});

test('only confirmed course/cart/tuition fulfillment promotes a customer; digital and unpaid orders do not', async () => {
    const payments = require('../src/modules/payments/service.js');
    mock.method(require('../src/modules/payments/coupons.js'), 'commit', async () => {});
    mock.method(require('../src/modules/enrollments/model.js'), 'updateOne', async () => ({}));
    mock.method(require('../src/modules/tuition/service.js'), 'fulfill', async () => {});
    const updates = mock.method(User, 'updateOne', async (filter, update) => {
        assert.equal(filter._id, 'buyer'); assert.deepEqual(filter.role.$in, ['guest', 'student']);
        assert.equal(update.$set.role, 'student'); assert.ok(update.$min.studentSince instanceof Date);
    });
    for (const status of ['pending', 'cancelled']) await payments.fulfill({ student: 'buyer', status, kind: 'course' });
    await payments.fulfill({ student: 'buyer', status: 'paid', kind: 'digital' });
    assert.equal(updates.mock.callCount(), 0);
    for (const kind of ['course', 'cart', 'tuition']) await payments.fulfill({ student: 'buyer', status: 'paid', kind,
        enrollment: 'one', enrollments: ['one', 'two'] });
    assert.equal(updates.mock.callCount(), 3);
});

test('guests cannot receive learning flags even with a pending class registration', async () => {
    const access = require('../src/modules/enrollments/access.js');
    mock.method(access, 'get', async () => ({ hasEnrollment: true, hasSelfPaced: true, hasLiveLearning: true, canPayTuition: true }));
    mock.method(require('../src/modules/tuition/model.js'), 'exists', async () => ({ _id: 'bill' }));
    let data;
    await require('../src/modules/enrollments/access.controller.js').get({ user: { id: 'buyer', role: 'guest' } }, {
        set() {}, json(value) { data = value; },
    }, error => { throw error; });
    assert.equal(data.role, 'guest');
    assert.equal(data.canUseLearning, false);
    assert.equal(data.hasEnrollment, false);
    assert.equal(data.canPayTuition, true);
});
