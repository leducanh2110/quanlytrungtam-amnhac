const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const Class = require('../src/modules/classes/model.js');
const Fee = require('../src/modules/tuition/model.js');
const Contact = require('../src/modules/contacts/model.js');
const access = require('../src/modules/enrollments/access.controller.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const buyer = '0123456789abcdef01234567';
const response = () => ({ set() { return this; }, json(value) { this.data = value; return this; } });
const next = error => { throw error; };
const query = data => ({ select() { return this; }, lean: async () => data });
const emptyAccess = { role: 'student', hasEnrollment: false, canUseLearning: false, hasSelfPaced: false, hasLiveLearning: false, canPayTuition: false };
beforeEach(() => mock.method(Fee, 'exists', async () => null));
afterEach(() => mock.restoreAll());

test('students without enrollments or class membership have no learning navigation', async () => {
    mock.method(Enrollment, 'find', filter => {
        assert.equal(filter.student, buyer); assert.equal(filter.status, 'confirmed'); return query([]);
    });
    mock.method(Class, 'exists', async () => null);
    const res = response(); await access.get({ user: { id: buyer, role: 'student' } }, res, next);
    assert.deepEqual(res.data, emptyAccess);
});
test('a confirmed enrollment enables learning navigation without bypassing activation', async () => {
    mock.method(Enrollment, 'find', filter => { assert.equal(filter.status, 'confirmed'); return query([{ enrollmentType: 'online_self_paced' }]); });
    const fallback = mock.method(Class, 'exists', async () => null);
    const res = response(); await access.get({ user: { id: buyer, role: 'student' } }, res, next);
    assert.deepEqual(res.data, { role: 'student', hasEnrollment: true, canUseLearning: true, hasSelfPaced: true, hasLiveLearning: false, canPayTuition: false }); assert.equal(fallback.mock.callCount(), 1);
});
test('legacy class members retain learning navigation', async () => {
    mock.method(Enrollment, 'find', () => query([]));
    mock.method(Class, 'exists', async filter => { assert.equal(filter.students, buyer); return { _id: buyer }; });
    const res = response(); await access.get({ user: { id: buyer, role: 'student' } }, res, next);
    assert.deepEqual(res.data, { role: 'student', hasEnrollment: true, canUseLearning: true, hasSelfPaced: false, hasLiveLearning: true, canPayTuition: true });
});
test('teachers and admins keep their staff navigation without an enrollment lookup', async () => {
    const exists = mock.method(Enrollment, 'find', () => { throw new Error('Not a student'); });
    for (const role of ['teacher', 'admin']) {
        const res = response(); await access.get({ user: { id: buyer, role } }, res, next);
        assert.equal(res.data.canUseLearning, true);
    }
    assert.equal(exists.mock.callCount(), 0);
});

async function serve(t) {
    mock.method(jwt, 'verify', role => ({ id: role }));
    mock.method(User, 'findById', role => ({ select: async () => ({ _id: buyer, role, studentSince: new Date(0) }) }));
    const app = express(); app.use(express.json());
    app.use('/api/auth', require('../src/modules/auth/routes.js'));
    app.use('/api/contacts', require('../src/modules/contacts/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => server.close(resolve)));
    return (path, role, method = 'GET', body) => fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
        method, headers: { 'Content-Type': 'application/json', ...(role ? { Authorization: `Bearer ${role}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
}
test('learning access endpoint requires authentication and returns only navigation flags', async t => {
    mock.method(Enrollment, 'find', () => query([])); mock.method(Class, 'exists', async () => null);
    const request = await serve(t);
    assert.equal((await request('/auth/learning-access')).status, 401);
    assert.deepEqual(await (await request('/auth/learning-access', 'student')).json(), emptyAccess);
});
test('guests can submit contact requests, while forged status fields are ignored', async t => {
    let saved;
    mock.method(Contact, 'create', async data => { saved = data; });
    const request = await serve(t);
    const result = await request('/contacts', null, 'POST', { name: 'Guest', email: 'guest@example.com',
        subject: 'Course advice', message: 'I would like to learn guitar.', status: 'closed' });
    assert.equal(result.status, 201); assert.equal(saved.email, 'guest@example.com'); assert.equal(saved.status, undefined);
    const body = await result.json(); assert.equal(body.email, undefined); assert.equal(body.message.includes('Đã gửi'), true);
});
test('invalid contact emails and messages are rejected before saving', async t => {
    const create = mock.method(Contact, 'create', () => { throw new Error('Invalid contact'); });
    const request = await serve(t);
    for (const body of [{ email: 'invalid', subject: 'Test', message: 'A long enough message' },
        { email: 'guest@example.com', subject: 'Test', message: 'short' }]) {
        assert.equal((await request('/contacts', null, 'POST', body)).status, 400);
    }
    assert.equal(create.mock.callCount(), 0);
});
test('contact inbox and status updates are admin-only and do not allow recipient changes', async t => {
    mock.method(Contact, 'find', () => ({ sort() { return this; }, limit: async () => [] }));
    mock.method(Contact, 'findByIdAndUpdate', async (id, update) => {
        assert.deepEqual(update, { $set: { status: 'closed' } }); return { _id: id, status: 'closed' };
    });
    const request = await serve(t);
    assert.equal((await request('/contacts')).status, 401);
    assert.equal((await request('/contacts', 'student')).status, 403);
    assert.equal((await request('/contacts', 'admin')).status, 200);
    assert.equal((await request(`/contacts/${buyer}`, 'student', 'PATCH', { status: 'closed' })).status, 403);
    assert.equal((await request(`/contacts/${buyer}`, 'admin', 'PATCH', { status: 'closed', email: 'attacker@example.com' })).status, 200);
});
