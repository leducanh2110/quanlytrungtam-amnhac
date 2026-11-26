const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const User = require('../src/modules/users/model.js');
const Class = require('../src/modules/classes/model.js');

const teacher = 'a'.repeat(24), otherTeacher = 'b'.repeat(24), student = 'c'.repeat(24), classId = 'd'.repeat(24);
const accounts = { teacher: { _id: teacher, role: 'teacher' }, other: { _id: otherTeacher, role: 'teacher' }, student: { _id: student, role: 'student', studentSince: new Date(0) } };
const query = value => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, then(a, b) { return Promise.resolve(value).then(a, b); } });
let server;
beforeEach(async () => {
    mock.method(require('jsonwebtoken'), 'verify', token => ({ id: accounts[token]._id }));
    mock.method(User, 'findById', id => query(Object.values(accounts).find(account => account._id === id)));
    const app = express(); app.use('/api/classes', require('../src/modules/classes/routes.js'));
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
});
afterEach(async () => {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); mock.restoreAll();
});
const get = (path = '/teaching', token = 'teacher') => fetch(`http://127.0.0.1:${server.address().port}/api/classes${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

test('teaching API returns every session room and student contacts only for the authenticated teacher', async () => {
    const schedule = [{ day: 'Monday', time: '19:00', room: 'Room A' }, { day: 'Wednesday', time: '18:00', room: 'Room B' }];
    const students = [{ _id: student, name: 'Student', email: 'student@example.test', phoneNumber: '0901234567' }];
    const population = [], selections = [];
    mock.method(Class, 'find', filter => {
        assert.deepEqual(Object.keys(filter), ['teacher']);
        assert.ok([teacher, otherTeacher].includes(filter.teacher));
        const result = query(filter.teacher === teacher ? [{ _id: classId, teacher, schedule, students, mode: 'online', meetingUrl: 'https://meet.example.test/room' }] : []);
        result.populate = function (field, projection) { population.push([field, projection]); return this; };
        result.select = function (projection) { selections.push(projection); return this; };
        return result;
    });
    // Client-supplied IDs must never let a teacher request a colleague's roster.
    const response = await get(`/teaching?teacher=${otherTeacher}`); assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.total, 1); assert.deepEqual(body.classes[0].schedule, schedule); assert.deepEqual(body.classes[0].students, students);
    assert.equal(body.classes[0].meetingUrl, 'https://meet.example.test/room');
    assert.ok(selections.includes('+meetingUrl')); assert.ok(population.some(([field, fields]) => field === 'students' && fields === 'name email phoneNumber'));
    const other = await get('/teaching', 'other'); assert.equal(other.status, 200); assert.deepEqual((await other.json()).classes, []);
});

test('students and anonymous visitors cannot access teaching rosters', async () => {
    mock.method(Class, 'find', () => { assert.fail('Unauthorized requests must not query teaching data'); });
    assert.equal((await get('/teaching', null)).status, 401);
    assert.equal((await get('/teaching', 'student')).status, 403);
});

test('a teacher cannot bypass the teaching list by opening another teacher class directly', async () => {
    mock.method(Class, 'findById', () => query({ _id: classId, teacher: otherTeacher, students: [student], mode: 'offline' }));
    const response = await get(`/${classId}`); assert.equal(response.status, 403);
    const body = await response.json(); assert.equal(body.students, undefined); assert.equal(body.schedule, undefined);
});
