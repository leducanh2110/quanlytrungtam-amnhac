const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Enrollment = require('../src/modules/enrollments/model.js');
const Course = require('../src/modules/courses/model.js');
const Class = require('../src/modules/classes/model.js');
const Fee = require('../src/modules/tuition/model.js');
const Material = require('../src/modules/materials/model.js');
const ids = { student: '1'.repeat(24), course: '2'.repeat(24), enrollment: '3'.repeat(24) };
const query = data => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, lean: async () => data,
    then(a, b) { return Promise.resolve(data).then(a, b); } });
const response = () => ({ code: 200, status(value) { this.code = value; return this; }, set() { return this; }, json(data) { this.data = data; return this; } });
const originalEnv = { ...process.env };
afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; });

test('A01: legacy content never exposes self-paced URLs to live enrollments', async () => {
    mock.method(Enrollment, 'findOne', () => query({ _id: ids.enrollment, student: ids.student, course: ids.course,
        enrollmentType: 'online_1v1', status: 'confirmed', activatedAt: new Date() }));
    mock.method(Fee, 'find', () => query([]));
    const courseRead = mock.method(Course, 'findById', () => query({ title: 'Private', lessons: [{ videoUrl: 'https://example.invalid/private.mp4' }] }));
    const res = response();
    await require('../src/modules/enrollments/online.controller.js').content({ user: { id: ids.student, role: 'student' }, params: { id: ids.enrollment } }, res, error => { throw error; });
    assert.equal(res.code, 403); assert.equal(courseRead.mock.callCount(), 0);
});

test('A02: an own tuition bill enables payment without enabling unpaid lessons or materials', async () => {
    mock.method(Enrollment, 'find', () => query([])); mock.method(Class, 'exists', async () => null);
    mock.method(Fee, 'exists', async filter => { assert.equal(filter.student, ids.student); return { _id: ids.enrollment }; });
    const flags = await require('../src/modules/enrollments/access.js').get(ids.student);
    assert.equal(flags.canPayTuition, true); assert.equal(flags.hasEnrollment, false);
    assert.equal(flags.hasSelfPaced, false); assert.equal(flags.hasLiveLearning, false);
    const { studentNavigation } = await import('../frontend/src/features/auth/studentNavigation.js');
    const links = studentNavigation(flags).map(item => item.to);
    assert.ok(links.includes('/student/tuition')); assert.ok(!links.includes('/student/materials')); assert.ok(!links.includes('/student/lectures'));
});

test('A01: live enrollments cannot write progress for self-paced lessons', async () => {
    mock.method(Enrollment, 'findOne', () => query({ _id: ids.enrollment, student: ids.student, course: ids.course,
        enrollmentType: 'offline_class', status: 'confirmed', activatedAt: new Date() }));
    const read = mock.method(Course, 'findById', () => assert.fail('Live enrollment cannot read self-paced content'));
    const res = response();
    await require('../src/modules/lectures/progress.controller.js').markComplete({ user: { id: ids.student },
        params: { enrollmentId: ids.enrollment }, body: { lessonId: '4'.repeat(24) } }, res, error => { throw error; });
    assert.equal(res.code, 403); assert.equal(read.mock.callCount(), 0);
});

test('A10: missing uploads return JSON 404 without reaching the React fallback', async t => {
    process.env.NODE_ENV = 'production'; process.env.FILE_STORAGE = 'local';
    mock.method(Material, 'findOne', () => query(null));
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dat-static-regression-'));
    await fs.writeFile(path.join(directory, 'index.html'), '<!doctype html><title>SPA fixture</title>');
    const paths = require('../src/config/paths.js'), previous = paths.frontendDist;
    paths.frontendDist = directory;
    t.after(async () => { paths.frontendDist = previous; await fs.unlink(path.join(directory, 'index.html')); await fs.rmdir(directory); });
    const app = require('../src/app.js').createApp();
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const base = `http://127.0.0.1:${server.address().port}`;
    const missing = await fetch(base + '/uploads/course-images/11111111-1111-4111-8111-111111111111.png');
    assert.equal(missing.status, 404); assert.match(missing.headers.get('content-type'), /json/);
    assert.equal((await missing.json()).code, 'FILE_NOT_FOUND');
    assert.equal((await fetch(base + '/api/does-not-exist')).status, 404);
    const spa = await fetch(base + '/student/orders'); assert.equal(spa.status, 200); assert.match(await spa.text(), /SPA fixture/);
});
