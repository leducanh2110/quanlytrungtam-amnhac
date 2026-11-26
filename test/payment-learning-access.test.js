const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const Enrollment = require('../src/modules/enrollments/model.js');
const Course = require('../src/modules/courses/model.js');
const Class = require('../src/modules/classes/model.js');
const User = require('../src/modules/users/model.js');
const Material = require('../src/modules/materials/model.js');
const Fee = require('../src/modules/tuition/model.js');
const objects = require('../src/shared/storage/objects.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const ids = { student: '1'.repeat(24), course: '2'.repeat(24), enrollment: '3'.repeat(24), material: '4'.repeat(24), lesson: '5'.repeat(24), otherCourse: '6'.repeat(24) };
const originalEnv = { ...process.env };
afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; });
const query = data => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, lean: async () => data,
    then(resolve, reject) { return Promise.resolve(data).then(resolve, reject); } });
const valueId = value => String(value?._id || value || '');
const matches = (row, filter) => Object.entries(filter).every(([key, expected]) => {
    const value = row[key];
    if (expected && typeof expected === 'object' && '$in' in expected) return expected.$in.includes(value);
    if (expected && typeof expected === 'object' && '$ne' in expected) return expected.$ne === null ? value != null : value !== expected.$ne;
    return valueId(value) === valueId(expected);
});
const empty = { hasEnrollment: false, canUseLearning: false, hasSelfPaced: false, hasLiveLearning: false, canPayTuition: false };

async function setup(t) {
    process.env.NODE_ENV = 'test'; process.env.FILE_STORAGE = 'local'; process.env.JWT_SECRET = 'payment-access-test-only';
    const course = new Course({ _id: ids.course, title: 'Paid course', onlineFormats: ['self_paced'],
        lessons: [{ _id: ids.lesson, title: 'Private lesson', videoUrl: 'https://example.com/private-lesson.mp4' }] });
    const enrollment = { _id: ids.enrollment, student: ids.student, course, status: 'pending', enrollmentType: 'online_self_paced', activatedAt: null };
    const state = { enrollments: [enrollment] };
    mock.method(Enrollment, 'find', filter => query(state.enrollments.filter(row => matches(row, filter))));
    mock.method(Enrollment, 'findOne', filter => query(state.enrollments.find(row => matches(row, filter)) || null));
    mock.method(Class, 'exists', async () => null);
    mock.method(Class, 'find', () => query([]));
    mock.method(Fee, 'find', () => query([]));
    mock.method(Fee, 'exists', async () => null);
    mock.method(Course, 'findById', () => query(course));
    mock.method(User, 'findById', () => query({ _id: ids.student, role: 'student', studentSince: new Date(0) }));
    mock.method(Material, 'findById', () => query({ _id: ids.material, title: 'Private sheet', course: ids.course,
        fileUrl: '/private/material-files/11111111-1111-4111-8111-111111111111.pdf', fileType: 'pdf', status: 'active' }));
    const storage = mock.method(objects, 'remote', async () => { throw new Error('Denied requests must not read storage'); });
    const app = express(); app.use(express.json());
    app.use('/api/auth', require('../src/modules/auth/routes.js'));
    app.use('/api/lectures', require('../src/modules/lectures/routes.js'));
    app.use('/api/materials', require('../src/modules/materials/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const token = jwt.sign({ id: ids.student }, process.env.JWT_SECRET);
    const request = (url, method = 'GET') => fetch(`http://127.0.0.1:${server.address().port}/api${url}`, {
        method, headers: { Authorization: `Bearer ${token}` },
    });
    return { request, state, enrollment, storage };
}

test('an unpaid self-paced purchase does not enable learning menus', async t => {
    const { request } = await setup(t);
    const response = await request('/auth/learning-access');
    assert.equal(response.status, 200); const flags = await response.json();
    assert.deepEqual(flags, { ...empty, role: 'student' });
    const { studentNavigation } = await import('../frontend/src/features/auth/studentNavigation.js');
    assert.deepEqual(studentNavigation(flags).map(item => item.to), ['/student/orders', '/consultations', '/profile']);
});

test('unpaid and cancelled courses stay out of the lecture list, including for an existing buyer', async t => {
    const { request, state } = await setup(t);
    assert.deepEqual(await (await request('/lectures/mine')).json(), []);
    state.enrollments.push({ ...state.enrollments[0], _id: '7'.repeat(24), course: { _id: ids.otherCourse, title: 'Already purchased' }, status: 'confirmed', activatedAt: new Date() });
    const courses = await (await request('/lectures/mine')).json();
    assert.deepEqual(courses.map(item => item.course._id), [ids.otherCourse]);
    state.enrollments[0].status = 'cancelled';
    assert.equal((await (await request('/lectures/mine')).json()).length, 1);
});

test('confirmed payment enables navigation while activation is still required for lesson and material access', async t => {
    const { request, enrollment } = await setup(t);
    enrollment.status = 'confirmed';
    const flags = await (await request('/auth/learning-access')).json(); assert.equal(flags.hasSelfPaced, true);
    assert.equal((await (await request('/lectures/mine')).json())[0].canStudy, false);
    assert.equal((await request(`/lectures/courses/${ids.course}`)).status, 403);
    assert.equal((await request(`/materials/${ids.material}`)).status, 403);
    enrollment.activatedAt = new Date();
    assert.equal((await (await request('/lectures/mine')).json())[0].canStudy, true);
    const content = await request(`/lectures/courses/${ids.course}`); assert.equal(content.status, 200);
    assert.equal((await content.json()).chapters[0].lessons[0].title, 'Private lesson');
    assert.equal((await request(`/materials/${ids.material}`)).status, 200);
});

test('pending payment cannot fetch course content, playback grants or material files through direct URLs', async t => {
    const { request, enrollment, storage } = await setup(t);
    for (const status of ['pending', 'cancelled']) {
        enrollment.status = status;
        // Even a stale activation timestamp must not unlock an unpaid enrollment.
        enrollment.activatedAt = new Date();
        for (const url of [`/lectures/courses/${ids.course}`, `/materials/${ids.material}`,
            `/materials/course/${ids.course}`, `/materials/${ids.material}/preview`, `/materials/${ids.material}/download`]) {
            assert.equal((await request(url)).status, 403, `${status}: ${url}`);
        }
        assert.equal((await request(`/lectures/courses/${ids.course}/lessons/${ids.lesson}/playback`, 'POST')).status, 403);
    }
    assert.equal(storage.mock.callCount(), 0);
});
