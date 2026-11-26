const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const Enrollment = require('../src/modules/enrollments/model.js');
const Class = require('../src/modules/classes/model.js');
const User = require('../src/modules/users/model.js');
const Fee = require('../src/modules/tuition/model.js');
const access = require('../src/modules/enrollments/access.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const ids = { student: '1'.repeat(24), class: '2'.repeat(24), course: '3'.repeat(24), enrollment: '4'.repeat(24), other: '5'.repeat(24) };
const query = data => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, lean: async () => data });
beforeEach(() => mock.method(Fee, 'exists', async () => null));
afterEach(() => mock.restoreAll());

for (const type of ['online_1v1', 'online_group', 'offline_class', 'offline_1v1', 'online']) {
    test(`${type} confirmed registration enables only live learning features`, async () => {
        mock.method(Enrollment, 'find', filter => { assert.equal(filter.student, ids.student); assert.equal(filter.status, 'confirmed'); return query([{ enrollmentType: type }]); });
        mock.method(Class, 'exists', async () => null);
        assert.deepEqual(await access.get(ids.student), { hasEnrollment: true, canUseLearning: true, hasSelfPaced: false, hasLiveLearning: true, canPayTuition: true });
    });
}
test('both enrollment groups and a self-paced buyer with manual class membership get combined navigation', async () => {
    let enrollments = [{ enrollmentType: 'online_self_paced' }, { enrollmentType: 'offline_class' }], member = null;
    mock.method(Enrollment, 'find', () => query(enrollments)); mock.method(Class, 'exists', async () => member);
    assert.deepEqual(await access.get(ids.student), { hasEnrollment: true, canUseLearning: true, hasSelfPaced: true, hasLiveLearning: true, canPayTuition: true });
    enrollments = [{ enrollmentType: 'online_self_paced' }]; member = { _id: ids.class };
    assert.deepEqual(await access.get(ids.student), { hasEnrollment: true, canUseLearning: true, hasSelfPaced: true, hasLiveLearning: true, canPayTuition: true });
});

test('shared menu matches the self-paced, live, mixed and guest requirements exactly', async () => {
    const { studentNavigation } = await import('../frontend/src/features/auth/studentNavigation.js');
    const paths = flags => studentNavigation(flags).map(item => item.to);
    const self = { hasEnrollment: true, hasSelfPaced: true, hasLiveLearning: false };
    const live = { hasEnrollment: true, hasSelfPaced: false, hasLiveLearning: true };
    assert.deepEqual(paths(self), ['/dashboard', '/student/lectures', '/student/materials', '/student/orders', '/consultations', '/profile']);
    assert.deepEqual(paths(live), ['/dashboard', '/student/classes', '/student/materials', '/student/orders', '/student/assignments', '/student/tuition', '/consultations']);
    assert.deepEqual(paths({ ...live, hasSelfPaced: true }), ['/dashboard', '/student/classes', '/student/lectures', '/student/materials', '/student/orders', '/student/assignments', '/student/tuition', '/consultations', '/profile']);
    assert.deepEqual(paths({}), ['/student/orders', '/consultations', '/profile']);
    assert.ok(studentNavigation(live, true).some(item => item.to === '/profile'), 'All accounts can edit their profile through the avatar');
});

async function serve(t, classes, enrollments, getBills = () => []) {
    mock.method(jwt, 'verify', role => ({ id: role }));
    mock.method(User, 'findById', role => ({ select: async () => ({ _id: ids.student, role, studentSince: new Date(0) }) }));
    mock.method(Class, 'find', filter => { assert.deepEqual(filter, { students: ids.student }); return query(classes); });
    mock.method(Enrollment, 'find', filter => {
        assert.equal(filter.student, ids.student); assert.ok(!filter.enrollmentType.$in.includes('online_self_paced'));
        assert.deepEqual(filter.status.$in, ['pending', 'confirmed']); return query(enrollments);
    });
    mock.method(Fee, 'find', filter => { assert.equal(filter.student, ids.student); return query(getBills()); });
    const app = express(); app.use('/api/classes', require('../src/modules/classes/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    return (role = 'student', extra = '') => fetch(`http://127.0.0.1:${server.address().port}/api/classes/my${extra}`, { headers: role ? { Authorization: `Bearer ${role}` } : {} });
}
const cls = overrides => ({ _id: ids.class, name: 'Lớp tối', mode: 'online', status: 'active', course: { _id: ids.course, title: 'Guitar' }, teacher: { name: 'Teacher' }, students: [ids.student, ids.other], note: 'Admin private note', meetingUrl: 'https://example.com/room', schedule: [{ day: 'Monday', time: '18:00', room: 'A1' }], ...overrides });
const registration = overrides => ({ _id: ids.enrollment, student: ids.student, classId: { _id: ids.class, name: 'Lớp tối' }, course: { _id: ids.course, title: 'Guitar' }, status: 'confirmed', activatedAt: new Date(), enrollmentType: 'online_group', ...overrides });

test('my classes is student-only and returns own schedules without classmates or admin notes', async t => {
    const request = await serve(t, [cls()], [registration()]);
    assert.equal((await request(null)).status, 401); assert.equal((await request('teacher')).status, 403); assert.equal((await request('admin')).status, 403);
    const response = await request('student', `?student=${ids.other}`); assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    const data = await response.json(); assert.equal(data.classes[0].schedule[0].time, '18:00'); assert.equal(data.classes[0].meetingUrl, 'https://example.com/room');
    assert.equal(data.classes[0].students, undefined); assert.equal(data.classes[0].note, undefined); assert.deepEqual(data.pendingEnrollments, []);
});

test('overdue fees keep the weekly schedule visible but hide the online meeting until payment', async t => {
    let bills = [{ class: ids.class }]; const request = await serve(t, [cls()], [registration()], () => bills);
    let data = await (await request()).json(); assert.equal(data.classes[0].tuitionBlocked, true); assert.equal(data.classes[0].meetingUrl, undefined); assert.equal(data.classes[0].schedule.length, 1);
    bills = []; data = await (await request()).json(); assert.equal(data.classes[0].tuitionBlocked, false); assert.equal(data.classes[0].canAccessLearning, true); assert.equal(data.classes[0].meetingUrl, 'https://example.com/room');
});

test('reserved online class membership does not reveal a meeting before activation', async t => {
    const request = await serve(t, [cls()], [registration({ status: 'pending', activatedAt: null })]);
    const data = await (await request()).json(); assert.equal(data.classes[0].activationRequired, true); assert.equal(data.classes[0].meetingUrl, undefined); assert.equal(data.classes[0].canAccessLearning, false);
});

test('offline and one-to-one requests without a class expose the requested schedule as pending only', async t => {
    const request = await serve(t, [cls({ mode: 'offline' })], [registration({ _id: ids.other, classId: null, enrollmentType: 'offline_1v1', preferredTime: 'Chiều thứ Bảy', teacherId: { name: 'Teacher' } })]);
    const data = await (await request()).json(); assert.equal(data.classes[0].meetingUrl, undefined); assert.equal(data.classes[0].canAccessLearning, true);
    assert.equal(data.pendingEnrollments.length, 1); assert.equal(data.pendingEnrollments[0].preferredTime, 'Chiều thứ Bảy'); assert.equal(data.pendingEnrollments[0].schedule, undefined);
});
