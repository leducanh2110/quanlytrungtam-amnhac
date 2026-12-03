const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const id = digit => digit.repeat(24);
const accounts = [
    { _id: id('1'), name: 'Pending', role: 'student' },
    { _id: id('2'), name: 'Paid buyer', role: 'student' },
    { _id: id('3'), name: 'Guest', role: 'student' },
    { _id: id('4'), name: 'Teacher', role: 'teacher' },
    { _id: id('5'), name: 'Admin', role: 'admin' },
];
afterEach(() => mock.restoreAll());
beforeEach(() => {
    mock.method(require('../src/modules/payments/checkout.model.js'), 'distinct', async () => [id('2')]);
});
async function serve(t) {
    mock.method(jwt, 'verify', role => ({ id: role }));
    mock.method(User, 'findById', role => ({ select: async () => ({ _id: role, role, studentSince: new Date(0) }) }));
    const app = express(); app.use('/api/users', require('../src/modules/users/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    return (query = '', role = 'admin') => fetch(`http://127.0.0.1:${server.address().port}/api/users${query}`, { headers: role ? { Authorization: `Bearer ${role}` } : {} });
}
function findUsers(callback, rows = accounts) {
    mock.method(User, 'find', filter => {
        callback?.(filter);
        return { select(fields) { assert.equal(fields, 'name email role studentSince phoneNumber avatar createdAt'); return this; },
            sort() { return this; }, lean: async () => rows };
    });
}
const query = data => ({ select() { return this; }, populate() { return this; }, lean: async () => data });
test('pending enrollments remain guests, paid buyers are students and staff roles are preserved', async t => {
    findUsers();
    mock.method(Enrollment, 'find', filter => {
        assert.equal(filter.enrollmentType, 'online_self_paced');
        assert.deepEqual(filter.status.$in, ['pending', 'confirmed']);
        assert.deepEqual(filter.student.$in, accounts.slice(0, 3).map(user => user._id));
        return query([{ _id: id('6'), student: id('1'), course: { _id: id('7'), title: 'Guitar tự học' }, enrollmentType: 'online_self_paced', status: 'pending' }]);
    });
    const request = await serve(t); const response = await request();
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    const data = await response.json();
    assert.deepEqual(data.users.map(user => user.group), ['guests', 'students', 'guests', 'teachers', 'admins']);
    assert.equal(data.users[2].role, 'guest'); assert.equal(data.total, 5);
    assert.equal(data.users[0].learning.courses[0].registrations[0].status, 'pending');
    assert.equal(data.users[3].learning, undefined);
});
test('admin user search matches name, email and phone with literal escaped regular expressions', async t => {
    findUsers(filter => {
        assert.deepEqual(filter.role, { $in: ['guest', 'student'] }); assert.ok(filter.$and); assert.deepEqual(filter.$or.map(value => Object.keys(value)[0]), ['name', 'email', 'phoneNumber']);
        for (const item of filter.$or) {
            const pattern = Object.values(item)[0]; assert.equal(pattern.$options, 'i');
            const regex = new RegExp(pattern.$regex, 'i'); assert.ok(regex.test('A+B[1].*')); assert.equal(regex.test('AAAB1xyz'), false);
        }
    });
    mock.method(Enrollment, 'find', () => query([]));
    const request = await serve(t);
    assert.equal((await request(`?role=student&search=${encodeURIComponent('A+B[1].*')}`)).status, 200);
});

test('student summaries include only digital courses and omit private fields', async t => {
    findUsers();
    const enrollmentQuery = mock.method(Enrollment, 'find', filter => {
        assert.equal(filter.enrollmentType, 'online_self_paced');
        return query([{ _id: id('6'), student: id('1'), course: { _id: id('7'), title: 'Guitar', lessons: ['PRIVATE VIDEO'] }, status: 'confirmed', activatedAt: new Date(), accessCode: 'PRIVATE CODE' }]);
    });
    const request = await serve(t); const response = await request(); const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.users[0].learning.courses[0].registrations[0].activated, true);
    assert.doesNotMatch(JSON.stringify(data), /PRIVATE/);
    assert.equal(enrollmentQuery.mock.callCount(), 1);
});

test('filtered user lists cannot attach another students course and missing course references remain readable', async t => {
    findUsers(undefined, [accounts[0]]);
    mock.method(Enrollment, 'find', filter => {
        assert.deepEqual(filter.student.$in, [id('1')]);
        return query([{ _id: id('6'), student: id('1'), course: null, enrollmentType: 'online_self_paced', status: 'confirmed' },
            { _id: id('7'), student: id('2'), course: { _id: id('9'), title: 'Other students course' }, status: 'confirmed' }]);
    });
    const request = await serve(t); const data = await (await request()).json();
    assert.equal(data.users.length, 1); assert.equal(data.users[0].learning.courses.length, 1);
    assert.equal(data.users[0].learning.courses[0].title, 'Khóa học đã ngừng cung cấp'); assert.equal(JSON.stringify(data).includes('Other students course'), false);
});

test('staff-only user listings do not query student learning data', async t => {
    findUsers(undefined, accounts.slice(3));
    const enrollments = mock.method(Enrollment, 'find', () => { throw new Error('No student lookup needed'); });
    const request = await serve(t); const response = await request(); assert.equal(response.status, 200);
    assert.equal(enrollments.mock.callCount(), 0);
});
test('invalid search values and roles are rejected before database access', async t => {
    const find = mock.method(User, 'find', () => { throw new Error('Must validate first'); });
    const request = await serve(t);
    for (const query of ['?search[x]=a', '?search=a&search=b', `?search=${'a'.repeat(101)}`, '?role=visitor', '?role[$ne]=admin']) {
        assert.equal((await request(query)).status, 400, query);
    }
    assert.equal(find.mock.callCount(), 0);
});
test('admin user listing stays private to admins', async t => {
    const find = mock.method(User, 'find', () => { throw new Error('Must authorize first'); });
    const request = await serve(t);
    for (const role of [undefined, 'student', 'teacher']) assert.equal((await request('', role || null)).status, role ? 403 : 401);
    assert.equal(find.mock.callCount(), 0);
});
