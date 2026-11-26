const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Fee = require('../src/modules/tuition/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const Class = require('../src/modules/classes/model.js');
const User = require('../src/modules/users/model.js');
const Course = require('../src/modules/courses/model.js');
const Checkout = require('../src/modules/payments/checkout.model.js');
const Material = require('../src/modules/materials/model.js');
const monthly = require('../src/modules/tuition/service.js');
const access = require('../src/modules/tuition/access.js');
const payments = require('../src/modules/payments/service.js');
const online = require('../src/modules/enrollments/online.controller.js');
const controller = require('../src/modules/tuition/controller.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const ids = { student: '1'.repeat(24), other: '2'.repeat(24), admin: '3'.repeat(24), teacher: '4'.repeat(24), class: '5'.repeat(24), course: '6'.repeat(24), enrollment: '7'.repeat(24), fee: '8'.repeat(24), order: '9'.repeat(24) };
const query = data => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, lean: async () => data, then(resolve, reject) { return Promise.resolve(data).then(resolve, reject); } });
const response = () => ({ code: 200, set() { return this; }, status(code) { this.code = code; return this; }, json(value) { this.data = value; return this; } });
const next = error => { throw error; };
const env = { ...process.env };
beforeEach(() => require('./helpers/payment-journal.cjs').install(mock));
beforeEach(() => mock.method(User, 'updateOne', async () => ({})));
afterEach(() => { mock.restoreAll(); process.env = { ...env }; });
const feeDoc = overrides => ({ _id: ids.fee, student: ids.student, course: ids.course, class: ids.class,
    enrollment: ids.enrollment, enrollmentType: 'online_group', status: 'pending', amount: 100000,
    period: '2026-11', dueDate: new Date(Date.now() - 86400000), title: 'Học phí tháng 11', className: 'Lớp tối', courseTitle: 'Guitar', ...overrides });
const caller = (role = 'student') => ({ user: { id: ids[role], role } });
function people() {
    mock.method(User, 'findById', id => query({ _id: id, studentSince: new Date(0), role: Object.keys(ids).find(key => ids[key] === String(id)), name: 'Student', email: 'student@example.com' }));
}
async function serve(t) {
    people(); mock.method(jwt, 'verify', role => ({ id: ids[role] }));
    const app = express(); app.use(express.json()); app.use('/api/monthly-fees', require('../src/modules/tuition/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    return (path = '', { role = 'student', method = 'GET', body } = {}) => fetch(`http://127.0.0.1:${server.address().port}/api/monthly-fees${path}`, {
        method, headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${role}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
}
function classTargets(mode = 'offline') {
    const cls = { _id: ids.class, course: ids.course, name: 'Lớp tối', students: [ids.student, ids.other], mode, maxStudents: 10 };
    mock.method(Class, 'findById', () => query(cls));
    mock.method(Course, 'findById', () => query({ _id: ids.course, title: 'Guitar' }));
    mock.method(User, 'find', () => query([{ _id: ids.student, name: 'Student', email: 'student@example.com' }, { _id: ids.other, name: 'Other', email: 'other@example.com' }]));
    mock.method(Enrollment, 'find', () => query([]));
    people(); return cls;
}

test('monthly fee endpoints enforce admin/student roles and reject invalid inputs before writes', async t => {
    const write = mock.method(Fee, 'updateOne', () => { throw new Error('Must authorize and validate'); });
    const request = await serve(t);
    assert.equal((await request('/mine', { role: null })).status, 401);
    assert.equal((await request('', { role: 'teacher' })).status, 403);
    assert.equal((await request('', { role: 'student', method: 'POST', body: {} })).status, 403);
    assert.equal((await request('/mine', { role: 'admin' })).status, 403);
    const valid = { classId: ids.class, title: 'Học phí', period: '2026-11', dueDate: '2026-11-30', amount: 100000 };
    for (const change of [{ amount: 0 }, { amount: -1 }, { amount: 1.5 }, { amount: Number.MAX_SAFE_INTEGER + 1 }, { period: '2026-13' }, { dueDate: '2026-02-30' }, { classId: 'bad' }, { enrollmentId: ids.enrollment }, { title: '' }]) {
        assert.equal((await request('', { role: 'admin', method: 'POST', body: { ...valid, ...change } })).status, 400, JSON.stringify(change));
    }
    assert.equal((await request('?classId=bad', { role: 'admin' })).status, 400);
    assert.equal((await request('?status=approved', { role: 'admin' })).status, 400);
    assert.equal(write.mock.callCount(), 0);
});
test('fee deadlines include the entire selected day in Vietnam, including leap day', () => {
    assert.equal(monthly.dueDate('2026-11-30').toISOString(), '2026-11-30T16:59:59.999Z');
    assert.equal(monthly.dueDate('2024-02-29').toISOString(), '2024-02-29T16:59:59.999Z');
});
test('class billing is idempotent by student/class/month, preserves invoices and supports the next month', async () => {
    classTargets(); const saved = new Map();
    mock.method(Fee, 'updateOne', async (filter, update) => {
        const key = `${filter.targetKey}:${filter.period}`;
        if (saved.has(key)) return { upsertedCount: 0 };
        saved.set(key, { _id: new mongoose.Types.ObjectId(), ...update.$setOnInsert }); return { upsertedCount: 1 };
    });
    mock.method(Fee, 'findOne', async filter => saved.get(`${filter.targetKey}:${filter.period}`));
    const data = { classId: ids.class, period: '2026-11', title: 'Học phí', amount: 100000, dueDate: '2026-11-30' };
    assert.equal((await monthly.create(data, ids.admin)).created, 2);
    assert.equal((await monthly.create(data, ids.admin)).existing, 2);
    const changed = await monthly.create({ ...data, amount: 200000 }, ids.admin);
    assert.equal(changed.created, 0); assert.equal(changed.conflicts.length, 2);
    assert.ok([...saved.values()].every(item => item.amount === 100000));
    assert.equal((await monthly.create({ ...data, period: '2026-12' }, ids.admin)).created, 2);
    assert.equal(saved.size, 4);
});
test('billing an individual with a class uses the same target as billing the whole class', async () => {
    classTargets();
    mock.method(Enrollment, 'findById', () => query({ _id: ids.enrollment, classId: ids.class, student: ids.student, course: ids.course, enrollmentType: 'offline_class', status: 'confirmed' }));
    const all = await monthly.targets({ classId: ids.class });
    const individual = await monthly.targets({ enrollmentId: ids.enrollment });
    assert.equal(individual[0].targetKey, all[0].targetKey);
});
test('self-paced and cancelled registrations cannot be billed for monthly tuition', async () => {
    for (const value of [{ enrollmentType: 'online_self_paced', status: 'confirmed' }, { enrollmentType: 'offline_1v1', status: 'cancelled' }, { enrollmentType: 'offline_1v1', status: 'pending' }]) {
        mock.method(Enrollment, 'findById', () => query(value));
        await assert.rejects(monthly.targets({ enrollmentId: ids.enrollment }), error => error.status === 400);
    }
});
test('manual online class members receive a pending monthly registration without pretending payment', async () => {
    classTargets('online'); const created = [];
    mock.method(Enrollment, 'findOneAndUpdate', async (filter, update) => { created.push(update.$setOnInsert); return { _id: filter._id, ...update.$setOnInsert }; });
    const targets = await monthly.targets({ classId: ids.class });
    assert.equal(targets.length, 2); assert.ok(targets.every(item => item.enrollmentType === 'online_group' && item.enrollment));
    assert.ok(created.every(item => item.status === 'pending' && !item.activatedAt));
});
test('students cannot read or pay someone elses fee and client prices cannot change tuition QR amounts', async t => {
    mock.method(Fee, 'findOne', async filter => {
        assert.equal(filter.student, ids.student);
        return filter._id === ids.fee ? feeDoc() : null;
    });
    let saved, creates = 0;
    mock.method(Checkout, 'findOne', async () => saved || null);
    mock.method(Checkout, 'create', async value => { creates++; saved = { _id: ids.order, ...value, status: 'pending' }; return saved; });
    mock.method(Fee, 'updateOne', async () => ({}));
    mock.method(payments, 'paymentConfig', () => ({ bank: 'Test Bank', accountNumber: '123456' }));
    const request = await serve(t);
    assert.equal((await request(`/${ids.other}`)).status, 404);
    assert.equal((await request(`/${ids.other}/checkout`, { method: 'POST' })).status, 404);
    for (let index = 0; index < 2; index++) {
        const response = await request(`/${ids.fee}/checkout`, { method: 'POST', body: { amount: 1, status: 'paid', student: ids.other } });
        assert.equal(response.status, 200); const data = await response.json();
        assert.equal(data.amount, 100000); assert.equal(data.status, 'pending'); assert.equal(data.kind, 'tuition');
    }
    assert.equal(creates, 1); assert.equal(saved.tuition, ids.fee); assert.equal(saved.enrollment, undefined); assert.equal(saved.student, ids.student);
});
test('a unique tuition checkout index handles concurrent retries without double billing', async t => {
    mock.method(Fee, 'findOne', async () => feeDoc());
    let reads = 0;
    mock.method(Checkout, 'findOne', async () => reads++ ? { _id: ids.order, kind: 'tuition', amount: 100000, status: 'pending' } : null);
    mock.method(Checkout, 'create', async () => { throw Object.assign(new Error('duplicate'), { code: 11000 }); });
    mock.method(Fee, 'updateOne', async () => ({}));
    mock.method(payments, 'paymentConfig', () => ({ bank: 'Test', accountNumber: '123' }));
    const request = await serve(t); assert.equal((await request(`/${ids.fee}/checkout`, { method: 'POST' })).status, 200);
    assert.equal(reads, 2);
    assert.ok(Checkout.schema.indexes().some(([keys, options]) => keys.tuition && options.unique && options.partialFilterExpression));
    assert.ok(Fee.schema.indexes().some(([keys, options]) => keys.targetKey && keys.period && options.unique));
});
test('matching SePay payments mark the monthly fee paid and replay repairs fulfillment without charging twice', async () => {
    process.env.SEPAY_WEBHOOK_API_KEY = 'monthly-test';
    const fee = feeDoc(), grant = [];
    let order = { _id: ids.order, kind: 'tuition', tuition: ids.fee, student: ids.student, status: 'pending', amount: 100000,
        reference: 'GC0123456789ABCDEF0123', accountNumber: '123456' };
    mock.method(Checkout, 'findOne', async () => order);
    const recorded = mock.method(Checkout, 'findOneAndUpdate', async (filter, update) => { order = { ...order, ...update.$set }; return order; });
    mock.method(Fee, 'findById', async () => fee);
    let changes = 0;
    mock.method(Fee, 'updateOne', async (filter, update) => { if (fee.status === filter.status) { Object.assign(fee, update.$set); changes++; } });
    mock.method(Class, 'exists', async () => true);
    mock.method(Enrollment, 'updateOne', async (filter, update) => grant.push({ filter, update }));
    const req = { get: () => 'Apikey monthly-test', body: { id: 501, transferType: 'in', transferAmount: 100000, accountNumber: '123456', content: order.reference } };
    await online.webhook(req, response(), next); await online.webhook(req, response(), next);
    assert.equal(recorded.mock.callCount(), 1); assert.equal(changes, 1); assert.equal(fee.status, 'paid');
    assert.equal(grant.length, 2); assert.equal(grant[0].update.$set.status, 'confirmed'); assert.ok(grant[0].update.$min.activatedAt);
    assert.deepEqual(grant[0].filter.status.$in, ['pending', 'confirmed']); assert.equal(grant[0].update.$set.accessCode, undefined);
});
test('wrong transfer amounts cannot pay tuition, and removed class members are not re-added by fulfillment', async () => {
    process.env.SEPAY_WEBHOOK_API_KEY = 'monthly-test';
    const fee = feeDoc();
    mock.method(Checkout, 'findOne', async () => ({ _id: ids.order, kind: 'tuition', tuition: ids.fee, amount: 100000, accountNumber: '123456', status: 'pending' }));
    const record = mock.method(Checkout, 'findOneAndUpdate', () => { throw new Error('Cannot record'); });
    await online.webhook({ get: () => 'Apikey monthly-test', body: { id: 501, transferType: 'in', transferAmount: 99999, accountNumber: '123456', content: 'GC0123456789ABCDEF0123' } }, response(), next);
    assert.equal(record.mock.callCount(), 0);
    mock.method(Fee, 'findById', async () => fee); mock.method(Fee, 'updateOne', async () => ({})); mock.method(Class, 'exists', async () => false);
    const grant = mock.method(Enrollment, 'updateOne', () => { throw new Error('Cannot restore removed membership'); });
    await monthly.fulfill({ _id: ids.order, status: 'paid', student: ids.student, tuition: ids.fee, amount: 100000, paidAt: new Date() });
    assert.equal(grant.mock.callCount(), 0);
});
test('overdue checks block only the relevant live enrollment; all arrears must be paid to restore it', async () => {
    const fees = [feeDoc(), feeDoc({ _id: ids.other })];
    mock.method(Fee, 'find', filter => query(fees.filter(fee => fee.status === 'pending' && fee.dueDate < filter.dueDate.$lt)));
    const enrollment = { _id: ids.enrollment, classId: ids.class, enrollmentType: 'online_group' };
    let res = response(); assert.equal(await access.enrollmentAccess(caller(), res, enrollment), false); assert.equal(res.code, 403); assert.equal(res.data.code, 'TUITION_OVERDUE');
    fees[0].status = 'paid'; assert.equal(await access.enrollmentAccess(caller(), response(), enrollment), false);
    assert.equal(await access.enrollmentAccess(caller(), response(), { ...enrollment, _id: 'a'.repeat(24), classId: 'b'.repeat(24) }), true);
    assert.equal(await access.enrollmentAccess(caller(), response(), { ...enrollment, enrollmentType: 'online_self_paced' }), true);
    fees[1].status = 'paid'; assert.equal(await access.enrollmentAccess(caller(), response(), enrollment), true);
});
test('future tuition does not lock access; offline and one-to-one registrations are checked too', async () => {
    let bill = feeDoc({ dueDate: new Date(Date.now() + 3600000) });
    mock.method(Fee, 'find', filter => query(bill.dueDate < filter.dueDate.$lt ? [bill] : []));
    for (const type of access.types) {
        const enrollment = { _id: ids.enrollment, classId: ids.class, enrollmentType: type };
        assert.equal(await access.enrollmentAccess(caller(), response(), enrollment), true);
    }
    bill.dueDate = new Date(0);
    for (const type of access.types) assert.equal(await access.enrollmentAccess(caller(), response(), { _id: ids.enrollment, enrollmentType: type }), false);
    assert.equal(await access.enrollmentAccess(caller('teacher'), response(), { enrollmentType: 'online_group' }), true);
});
test('offline class assignments are denied after tuition expires, even with valid membership', async () => {
    mock.method(Class, 'findById', async () => ({ _id: ids.class, mode: 'offline', students: [ids.student] }));
    mock.method(Fee, 'find', () => query([feeDoc()]));
    const res = response(); const allowed = await require('../src/modules/classes/access.js')(caller(), res, ids.class);
    assert.equal(allowed, null); assert.equal(res.data.code, 'TUITION_OVERDUE');
});
test('course lists retain self-paced purchases while overdue live-class materials are excluded', async () => {
    mock.method(Fee, 'find', () => query([feeDoc()]));
    mock.method(Class, 'find', () => query([{ _id: ids.class, course: ids.course, mode: 'online' }]));
    mock.method(Enrollment, 'find', () => query([
        { _id: ids.enrollment, course: ids.course, classId: ids.class, enrollmentType: 'online_group', activatedAt: new Date() },
        { _id: 'a'.repeat(24), course: 'b'.repeat(24), enrollmentType: 'online_self_paced', activatedAt: new Date() },
    ]));
    const result = await access.accessible(ids.student);
    assert.deepEqual(result.courses, ['b'.repeat(24)]); assert.deepEqual(result.classes, []);
    assert.equal(await access.courseAccess(caller(), response(), 'b'.repeat(24)), true);
    const res = response(); assert.equal(await access.courseAccess(caller(), res, ids.course), false); assert.equal(res.data.code, 'TUITION_OVERDUE');
});
test('admin statistics filter months/classes but keep unpaid/paid totals when the list selects a status', async t => {
    mock.method(Fee, 'countDocuments', async filter => { assert.equal(filter.status, 'paid'); return 1; });
    mock.method(Fee, 'find', () => query([feeDoc({ status: 'paid', paidAt: new Date() })]));
    mock.method(Fee, 'aggregate', async pipeline => {
        assert.equal(pipeline[0].$match.period, '2026-11'); assert.equal(String(pipeline[0].$match.class), ids.class);
        assert.equal(pipeline[0].$match.status, undefined);
        assert.ok(pipeline[1].$facet.byClass); return [{ summary: [{ paidCount: 1, unpaidCount: 2, overdueCount: 1, paidAmount: 100000 }], byClass: [{ className: 'Lớp tối', paidCount: 1 }] }];
    });
    const request = await serve(t); const res = await request(`?period=2026-11&classId=${ids.class}&status=paid`, { role: 'admin' });
    assert.equal(res.status, 200); const data = await res.json(); assert.equal(data.fees[0].effectiveStatus, 'paid'); assert.equal(data.summary.unpaidCount, 2); assert.equal(data.byClass[0].paidCount, 1);
});
test('tuition notices use the current recipients email and durable retry leaves the fee payable', async () => {
    const fee = feeDoc({ noticeAttempts: 1 }); people();
    mock.method(Fee, 'findOneAndUpdate', async () => fee);
    let update;
    mock.method(Fee, 'updateOne', async (_, value) => { update = value; });
    mock.method(payments, 'sendMail', async mail => { assert.equal(mail.to, 'student@example.com'); assert.match(mail.text, /student\/tuition/); throw new Error('SMTP down'); });
    await monthly.sendNotice(ids.fee);
    assert.ok(update.$set.noticeNextAttemptAt > new Date()); assert.equal(update.$set.status, undefined); assert.equal(fee.status, 'pending'); assert.equal(update.$unset.noticeLockUntil, 1);
});
test('teacher-led online enrollments no longer create a one-time course QR', async () => {
    mock.method(Enrollment, 'findOne', async () => ({ _id: ids.enrollment, status: 'pending', enrollmentType: 'online_1v1' }));
    const create = mock.method(Checkout, 'create', () => { throw new Error('Monthly fees replace upfront payment'); });
    const res = response(); await online.checkout({ ...caller(), params: { id: ids.enrollment }, body: {} }, res, next);
    assert.equal(res.code, 409); assert.equal(res.data.code, 'MONTHLY_TUITION'); assert.equal(create.mock.callCount(), 0);
});
test('a fee attached before class assignment is not charged twice after class assignment', async () => {
    classTargets();
    const old = feeDoc({ targetKey: `enrollment:${ids.enrollment}`, class: undefined, dueDate: monthly.dueDate('2026-11-10') });
    mock.method(Enrollment, 'find', () => query([{ _id: ids.enrollment, student: ids.student, enrollmentType: 'offline_class' }]));
    mock.method(User, 'find', () => query([{ _id: ids.student, name: 'Student' }]));
    mock.method(Fee, 'updateOne', async () => { throw Object.assign(new Error('same enrollment and month'), { code: 11000 }); });
    mock.method(Fee, 'findOne', async filter => filter.enrollment === ids.enrollment ? old : null);
    const result = await monthly.create({ classId: ids.class, title: old.title, amount: old.amount, period: old.period, dueDate: '2026-11-10' }, ids.admin);
    assert.equal(result.created, 0); assert.equal(result.existing, 1); assert.equal(result.feeIds[0], ids.fee);
    assert.ok(Fee.schema.indexes().some(([keys, options]) => keys.enrollment && keys.period && options.unique && options.partialFilterExpression));
});
test('tuition receipt SMTP failure preserves paid status and grants access before durable email retry', async () => {
    process.env.SMTP_HOST = 'smtp.example.test'; process.env.SMTP_FROM = 'school@example.test'; process.env.APP_URL = 'https://school.example.test';
    const fee = feeDoc();
    const order = { _id: ids.order, kind: 'tuition', tuition: ids.fee, student: ids.student, status: 'paid', amount: 100000, paidAt: new Date(), emailAttempts: 1, reference: 'GC0123456789ABCDEF0123' };
    mock.method(Checkout, 'findOneAndUpdate', () => query(order));
    mock.method(Fee, 'findById', async () => fee);
    mock.method(Fee, 'updateOne', async (_, update) => { if (update.$set.status) fee.status = update.$set.status; });
    mock.method(Class, 'exists', async () => true); people();
    const granted = mock.method(Enrollment, 'updateOne', async () => ({}));
    let retry;
    mock.method(Checkout, 'updateOne', async (_, update) => { retry = update; return { matchedCount: 1 }; });
    mock.method(require('nodemailer'), 'createTransport', () => ({ sendMail: async mail => { assert.match(mail.subject, /học phí/); throw new Error('SMTP unavailable'); } }));
    await payments.deliverEmail(ids.order);
    assert.equal(fee.status, 'paid'); assert.equal(granted.mock.callCount(), 1);
    assert.ok(retry.$set.emailNextAttemptAt > new Date()); assert.equal(retry.$set.status, undefined);
});
test('old material file URLs enforce login and cannot bypass overdue course authorization', async t => {
    people(); mock.method(jwt, 'verify', () => ({ id: ids.student }));
    mock.method(Material, 'findOne', filter => query(new RegExp(filter.fileUrl.$regex, filter.fileUrl.$options).test('/uploads/course.pdf') ? { course: ids.course } : null));
    let debts = [feeDoc()];
    mock.method(Fee, 'find', () => query(debts));
    mock.method(Enrollment, 'find', () => query([{ _id: ids.enrollment, course: ids.course, enrollmentType: 'online_group', activatedAt: new Date(), classId: ids.class }]));
    mock.method(Class, 'find', () => query([{ _id: ids.class, course: ids.course, mode: 'online' }]));
    const app = express(); app.use('/uploads', require('../src/modules/materials/legacyAccess.js'), (req, res) => res.send('PRIVATE FILE')); app.use(errorHandler);
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const url = `http://127.0.0.1:${server.address().port}/uploads/course.pdf`;
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url.replace('course.pdf', '%63ourse.pdf'))).status, 401);
    assert.equal((await fetch(url.replace('course.pdf', 'COURSE.PDF'))).status, 401);
    const res = await fetch(url, { headers: { Authorization: 'Bearer student' } }); assert.equal(res.status, 403); assert.equal((await res.json()).code, 'TUITION_OVERDUE');
    debts = [];
    const restored = await fetch(url, { headers: { Authorization: 'Bearer student' } }); assert.equal(restored.status, 200); assert.equal(await restored.text(), 'PRIVATE FILE');
});
