const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const Class = require('../src/modules/classes/model.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const id = digit => digit.repeat(24);
const accounts = [
    { _id: id('1'), name: 'Pending', role: 'student' },
    { _id: id('2'), name: 'Class member', role: 'student' },
    { _id: id('3'), name: 'Guest', role: 'student' },
    { _id: id('4'), name: 'Teacher', role: 'teacher' },
    { _id: id('5'), name: 'Admin', role: 'admin' },
];
afterEach(() => mock.restoreAll());
beforeEach(() => mock.method(require('../src/modules/payments/checkout.model.js'), 'distinct', async () => []));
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
test('unpaid enrollments and class placement remain guests and staff roles are preserved', async t => {
    findUsers();
    mock.method(Enrollment, 'find', filter => {
        assert.deepEqual(filter.status.$in, ['pending', 'confirmed']);
        assert.deepEqual(filter.student.$in, accounts.slice(0, 3).map(user => user._id));
        return query([{ _id: id('6'), student: id('1'), course: { _id: id('7'), title: 'Guitar tự học' }, enrollmentType: 'online_self_paced', status: 'pending' }]);
    });
    mock.method(Class, 'find', filter => {
        assert.equal(filter.students.$in.length, 3);
        return query([{ _id: id('8'), name: 'Lớp tối', course: { _id: id('7'), title: 'Guitar tự học' }, students: [id('2')], mode: 'offline', status: 'active' }]);
    });
    const request = await serve(t); const response = await request();
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    const data = await response.json();
    assert.deepEqual(data.users.map(user => user.group), ['guests', 'guests', 'guests', 'teachers', 'admins']);
    assert.equal(data.users[2].role, 'guest'); assert.equal(data.total, 5);
    assert.equal(data.users[0].learning.courses[0].registrations[0].status, 'pending'); assert.equal(data.users[0].learning.classes.length, 0);
    assert.equal(data.users[1].learning.courses[0].throughClass, true); assert.equal(data.users[1].learning.courses[0].registrations.length, 0);
    assert.equal(data.users[1].learning.classes[0].name, 'Lớp tối'); assert.equal(data.users[3].learning, undefined);
});
test('admin user search matches name, email and phone with literal escaped regular expressions', async t => {
    findUsers(filter => {
        assert.deepEqual(filter.role, { $in: ['guest', 'student'] }); assert.ok(filter.$and); assert.deepEqual(filter.$or.map(value => Object.keys(value)[0]), ['name', 'email', 'phoneNumber']);
        for (const item of filter.$or) {
            const pattern = Object.values(item)[0]; assert.equal(pattern.$options, 'i');
            const regex = new RegExp(pattern.$regex, 'i'); assert.ok(regex.test('A+B[1].*')); assert.equal(regex.test('AAAB1xyz'), false);
        }
    });
    mock.method(Enrollment, 'find', () => query([])); mock.method(Class, 'find', () => query([]));
    const request = await serve(t);
    assert.equal((await request(`?role=student&search=${encodeURIComponent('A+B[1].*')}`)).status, 200);
});

test('student cards merge course formats and class membership without duplicates or private fields', async t => {
    findUsers();
    const course = { _id: id('7'), title: 'Guitar', lessons: ['PRIVATE VIDEO'] };
    const cls = { _id: id('8'), name: 'Lớp guitar 1–1', course, students: [id('1'), id('9')], mode: 'offline', maxStudents: 1, status: 'active', meetingUrl: 'PRIVATE ROOM', note: 'PRIVATE NOTE' };
    const enrollments = [
        { _id: id('6'), student: id('1'), course, enrollmentType: 'online_self_paced', status: 'confirmed', activatedAt: new Date(), accessCode: 'PRIVATE CODE' },
        { _id: id('9'), student: id('1'), course, enrollmentType: 'offline_1v1', status: 'confirmed', classId: { _id: cls._id, name: cls.name } },
        { _id: id('8'), student: id('2'), course: { _id: id('6'), title: 'Khóa khác' }, enrollmentType: 'online_group', status: 'pending', classId: { _id: id('9'), name: 'Lớp chờ xếp' } },
    ];
    const enrollmentQuery = mock.method(Enrollment, 'find', () => query(enrollments));
    const classQuery = mock.method(Class, 'find', () => query([cls]));
    const request = await serve(t); const response = await request(); const data = await response.json();
    assert.equal(response.status, 200); const first = data.users[0].learning, second = data.users[1].learning;
    assert.equal(first.courses.length, 1); assert.equal(first.courses[0].registrations.length, 2); assert.equal(first.courses[0].registrations[0].activated, true);
    assert.equal(first.classes.length, 1); assert.equal(first.classes[0].oneToOne, true);
    assert.equal(second.courses.length, 1); assert.equal(second.courses[0].title, 'Khóa khác'); assert.equal(second.classes.length, 0);
    assert.equal(second.courses[0].registrations[0].class.name, 'Lớp chờ xếp');
    assert.equal(JSON.stringify(data).includes('PRIVATE'), false); assert.equal(first.classes[0].students, undefined);
    assert.equal(enrollmentQuery.mock.callCount(), 1); assert.equal(classQuery.mock.callCount(), 1);
});

test('filtered user lists cannot attach another students course and missing course references remain readable', async t => {
    findUsers(undefined, [accounts[0]]);
    mock.method(Enrollment, 'find', filter => {
        assert.deepEqual(filter.student.$in, [id('1')]);
        return query([{ _id: id('6'), student: id('1'), course: null, enrollmentType: 'online_self_paced', status: 'confirmed' },
            { _id: id('7'), student: id('2'), course: { _id: id('9'), title: 'Other students course' }, status: 'confirmed' }]);
    });
    mock.method(Class, 'find', () => query([]));
    const request = await serve(t); const data = await (await request()).json();
    assert.equal(data.users.length, 1); assert.equal(data.users[0].learning.courses.length, 1);
    assert.equal(data.users[0].learning.courses[0].title, 'Khóa học đã ngừng cung cấp'); assert.equal(JSON.stringify(data).includes('Other students course'), false);
});

test('staff-only user listings do not query student learning data', async t => {
    findUsers(undefined, accounts.slice(3));
    const enrollments = mock.method(Enrollment, 'find', () => { throw new Error('No student lookup needed'); });
    const classes = mock.method(Class, 'find', () => { throw new Error('No class lookup needed'); });
    const request = await serve(t); const response = await request(); assert.equal(response.status, 200);
    assert.equal(enrollments.mock.callCount(), 0); assert.equal(classes.mock.callCount(), 0);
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
