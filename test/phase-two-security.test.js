const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Path = require('../src/modules/courses/learning-path.model.js');
const Course = require('../src/modules/courses/model.js');
const Class = require('../src/modules/classes/model.js');
const Fee = require('../src/modules/tuition/model.js');
const Material = require('../src/modules/materials/model.js');
const controller = require('../src/modules/courses/learning-path.controller.js');
const errors = require('../src/middlewares/errorHandler.js');
const id = n => String(n).repeat(24);
const query = data => ({ select() { return this; }, populate() { return this; }, sort() { return this; },
    lean() { return this; }, then(a, b) { return Promise.resolve(data).then(a, b); } });
const response = () => ({ statusCode: 200, status(n) { this.statusCode = n; return this; }, json(data) { this.data = data; return this; } });
const environment = { ...process.env };
afterEach(() => { mock.restoreAll(); process.env = { ...environment }; });
const invoke = (fn, req, res) => fn(req, res, error => errors.errorHandler(error, req, res, () => {}));

test('P02: a teacher cannot update a learning path for an unassigned course, even if they created it', async () => {
    const path = { _id: id(1), course: id(2), createdBy: id(3) };
    mock.method(Path, 'findById', () => query(path));
    mock.method(Course, 'findById', () => query({ _id: id(2), teacherId: id(4) }));
    mock.method(Class, 'exists', async () => null);
    const update = mock.method(Path, 'findByIdAndUpdate', () => query(path));
    const req = { params: { id: id(1) }, user: { id: id(3), role: 'teacher' }, body: { title: 'Unauthorized update' } }, res = response();
    await invoke(controller.updateLearningPath, req, res);
    assert.equal(res.statusCode, 403); assert.equal(update.mock.callCount(), 0);
});

test('P02: an unassigned teacher cannot add, edit or remove topics', async () => {
    const save = mock.fn(async () => {}), topics = [{ _id: id(5), title: 'Original' }];
    topics.id = () => topics[0]; topics.pull = mock.fn();
    mock.method(Path, 'findById', () => query({ _id: id(1), course: id(2), topics, save }));
    mock.method(Course, 'findById', () => query({ _id: id(2), teacherId: id(4) }));
    mock.method(Class, 'exists', async () => null);
    for (const action of ['addTopic', 'updateTopic', 'removeTopic']) {
        const req = { params: { id: id(1), topicId: id(5) }, user: { id: id(3), role: 'teacher' }, body: { title: 'Changed', weekNumber: 1 } }, res = response();
        await invoke(controller[action], req, res); assert.equal(res.statusCode, 403, action);
    }
    assert.equal(save.mock.callCount(), 0); assert.equal(topics[0].title, 'Original');
});

test('P02: assigned course teachers, class teachers and admins retain update access', async () => {
    mock.method(Path, 'findById', () => query({ _id: id(1), course: id(2) }));
    const update = mock.method(Path, 'findByIdAndUpdate', () => query({ _id: id(1), title: 'Updated' }));
    for (const scope of ['course', 'class', 'admin']) {
        mock.method(Course, 'findById', () => query({ _id: id(2), teacherId: scope === 'course' ? id(3) : id(4) }));
        mock.method(Class, 'exists', async filter => { assert.equal(String(filter.teacher), id(3)); return scope === 'class' ? { _id: id(6) } : null; });
        const req = { params: { id: id(1) }, user: { id: id(3), role: scope === 'admin' ? 'admin' : 'teacher' }, body: { title: 'Updated' } }, res = response();
        await invoke(controller.updateLearningPath, req, res); assert.equal(res.statusCode, 200, scope);
    }
    assert.equal(update.mock.callCount(), 3);
});

test('P03: students see class schedule but not classmates contacts or staff notes; teachers retain roster', async () => {
    const cls = { _id: id(1), name: 'Class fixture', mode: 'offline', course: id(2), teacher: id(3), students: [id(4), id(5)], note: 'Staff private note', schedule: [{ day: 'Monday', time: '18:00', room: 'Room A' }] };
    const populated = { ...cls, students: [{ _id: id(4), name: 'Me', email: 'me@example.invalid' }, { _id: id(5), name: 'Other', email: 'other@example.invalid', phoneNumber: '123456789' }], teacher: { _id: id(3), name: 'Teacher', email: 'teacher@example.invalid' } };
    mock.method(Class, 'findById', () => ({ ...query(populated), then(a, b) { return Promise.resolve(cls).then(a, b); }, populate() { return query(populated); } }));
    mock.method(Fee, 'find', () => query([]));
    for (const role of ['student', 'teacher', 'admin']) {
        const req = { params: { id: id(1) }, user: { id: role === 'student' ? id(4) : id(3), role } }, res = response();
        await invoke(require('../src/modules/classes/controller.js').getClassById, req, res);
        assert.equal(res.statusCode, 200); assert.equal(res.data.schedule[0].room, 'Room A');
        const payload = JSON.stringify(res.data);
        if (role === 'student') { assert.ok(!payload.includes('other@example.invalid')); assert.ok(!payload.includes('123456789')); assert.equal(res.data.note, undefined); }
        else { assert.ok(payload.includes('other@example.invalid')); assert.equal(res.data.note, cls.note); }
    }
});

test('P03: public learning paths never expose author email or paid resource URLs', async () => {
    mock.method(Path, 'find', () => query([{ toObject: () => ({ _id: id(1), title: 'Overview', createdBy: { _id: id(3), name: 'Teacher', email: 'private@example.invalid' }, topics: [{ title: 'Week 1', resources: ['https://example.invalid/paid.pdf'] }] }) }]));
    const req = { params: { courseId: id(2) } }, res = response();
    await invoke(controller.getLearningPathByCourse, req, res);
    assert.equal(res.statusCode, 200); assert.ok(!JSON.stringify(res.data).includes('private@example.invalid'));
    assert.deepEqual(res.data.learningPaths[0].topics[0].resources, []);
    assert.equal(res.data.learningPaths[0].createdBy.name, 'Teacher');
});

test('P06: production controller errors do not expose database messages or paths', async () => {
    process.env.NODE_ENV = 'production';
    mock.method(console, 'error', () => {});
    mock.method(Material, 'findById', () => { throw new Error('PRIVATE_DATABASE_CREDENTIAL_MARKER'); });
    const req = { params: { id: id(1) }, user: { id: id(3), role: 'admin' } }, res = response();
    await invoke(require('../src/modules/materials/controller.js').getMaterialById, req, res);
    assert.equal(res.statusCode, 500); assert.ok(!JSON.stringify(res.data).includes('PRIVATE_DATABASE_CREDENTIAL_MARKER'));
    const central = response(); errors.errorHandler(new Error('PRIVATE_DATABASE_CREDENTIAL_MARKER'), req, central, () => {});
    assert.ok(!JSON.stringify(central.data).includes('PRIVATE_DATABASE_CREDENTIAL_MARKER'));
    assert.equal(central.data.stack, undefined);
});

test('P06: malformed IDs and duplicate keys return safe 400 responses', () => {
    process.env.NODE_ENV = 'production'; mock.method(console, 'error', () => {});
    for (const error of [Object.assign(new Error('private'), { name: 'CastError', kind: 'ObjectId' }), Object.assign(new Error('private'), { code: 11000 })]) {
        const res = response(); errors.errorHandler(error, {}, res, () => {});
        assert.equal(res.statusCode, 400); assert.ok(!JSON.stringify(res.data).includes('private'));
    }
});

test('P06: backend-only production has JSON 404 instead of a missing React index error', async t => {
    process.env.NODE_ENV = 'production'; process.env.FILE_STORAGE = 'local'; mock.method(console, 'error', () => {});
    const paths = require('../src/config/paths.js'), original = paths.frontendDist;
    paths.frontendDist = require('node:path').join(require('node:os').tmpdir(), `dat-absent-${require('node:crypto').randomUUID()}`);
    t.after(() => { paths.frontendDist = original; });
    const app = require('../src/app.js').createApp();
    const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const result = await fetch(`http://127.0.0.1:${server.address().port}/unknown-page`);
    assert.equal(result.status, 404); assert.match(result.headers.get('content-type'), /json/);
    assert.ok(!(await result.text()).includes('index.html'));
});
