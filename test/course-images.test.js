const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('fs/promises');
const path = require('path');
const User = require('../src/modules/users/model.js');
const Course = require('../src/modules/courses/model.js');
const Category = require('../src/modules/courses/category.model.js');
const Class = require('../src/modules/classes/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const images = require('../src/modules/courses/images.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');

const courseId = '0123456789abcdef01234567';
const oldImage = '/uploads/course-images/01234567-89ab-cdef-0123-456789abcdef.png';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZxoAAAAASUVORK5CYII=', 'base64');
const query = value => ({ select() { return this; }, populate() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });
const location = url => path.join(images.directory, path.basename(url));
afterEach(() => mock.restoreAll());

async function serve(t) {
    mock.method(require('../src/modules/materials/model.js'), 'exists', async () => false);
    mock.method(require('../src/modules/courses/learning-path.model.js'), 'exists', async () => false);
    const files = new Map();
    mock.method(fs, 'mkdir', async () => {});
    mock.method(fs, 'writeFile', async (file, bytes, options) => { assert.equal(path.dirname(file), images.directory); assert.equal(options.flag, 'wx'); files.set(file, Buffer.from(bytes)); });
    mock.method(fs, 'unlink', async file => { if (!files.delete(file)) throw Object.assign(new Error('not found'), { code: 'ENOENT' }); });
    mock.method(jwt, 'verify', token => ({ id: token }));
    mock.method(User, 'findById', id => ({ select: async () => ({ _id: id, role: id, studentSince: new Date(0) }) }));
    mock.method(Course, 'exists', async () => false);
    mock.method(Category, 'exists', async () => true);
    mock.method(Course.prototype, 'save', async function () { await this.validate(); return this; });
    mock.method(Course.prototype, 'populate', async function () { return this; });
    const app = express(); app.use(express.json());
    app.use('/api/courses', require('../src/modules/courses/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => server.close(resolve)));
    const request = (url = '/api/courses', { method = 'POST', role = 'admin', body } = {}) => fetch(`http://127.0.0.1:${server.address().port}${url}`, {
        method, headers: { ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(role ? { Authorization: `Bearer ${role}` } : {}) },
        ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }),
    });
    return { files, request };
}

function form(fields = { title: 'Guitar cơ bản', price: 100000, onlineFormats: ['self_paced', 'group'] }, bytes = png, type = 'image/png') {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    body.append('image', new Blob([bytes], { type }), '../../untrusted-name.svg');
    return body;
}

test('new courses require an uploaded image and cannot accept a forged image URL', async t => {
    const { request, files } = await serve(t);
    for (const body of [{ title: 'Guitar' }, { title: 'Guitar', image: oldImage }, { title: 'Guitar', image: 'https://example.com/photo.jpg' }]) {
        const result = await request(undefined, { body });
        assert.equal(result.status, 400); assert.match((await result.json()).message, /ảnh đại diện/);
    }
    assert.equal(files.size, 0);
});

test('multipart creation stores its own image and preserves formats, price and category data', async t => {
    const { request, files } = await serve(t);
    const result = await request(undefined, { body: form({ title: 'Guitar cơ bản', price: 120000, category: '', onlineFormats: ['self_paced', 'group'], image: oldImage }) });
    assert.equal(result.status, 201);
    const course = await result.json();
    assert.match(course.image, /^\/uploads\/course-images\/[a-f0-9-]{36}\.png$/);
    assert.notEqual(course.image, oldImage); assert.equal(course.price, 120000);
    assert.deepEqual(course.onlineFormats, ['self_paced', 'group']); assert.equal(course.category, null);
    assert.equal(course.slug, 'guitar-co-ban'); assert.equal(files.size, 1);
    assert.deepEqual(files.get(location(course.image)), png);
});

test('course images reject unauthorized users, unsupported types, fake images, oversized and multiple files', async t => {
    const { request, files } = await serve(t);
    for (const role of [null, 'student', 'teacher']) {
        assert.equal((await request(undefined, { role, body: form() })).status, role ? 403 : 401);
    }
    for (const body of [form({}, Buffer.from('<svg/>'), 'image/svg+xml'), form({}, Buffer.from('not an image'), 'image/png')]) {
        assert.equal((await request(undefined, { body })).status, 400);
    }
    const tooLarge = await request(undefined, { body: form({}, Buffer.alloc(images.maxSize + 1), 'image/png') });
    assert.equal(tooLarge.status, 400); assert.match((await tooLarge.json()).message, /5 MB/);
    const multiple = form(); multiple.append('image', new Blob([png], { type: 'image/png' }), 'second.png');
    assert.equal((await request(undefined, { body: multiple })).status, 400);
    assert.equal(files.size, 0);
});

test('invalid multipart fields and nonexistent categories do not leave uploaded files', async t => {
    const { request, files } = await serve(t);
    assert.equal((await request(undefined, { body: form({ title: 'Guitar', onlineFormats: '{broken' }) })).status, 400);
    assert.equal((await request(undefined, { body: form({ title: 'Guitar', price: -1 }) })).status, 400);
    mock.method(Category, 'exists', async () => false);
    assert.equal((await request(undefined, { body: form({ title: 'Guitar', category: courseId }) })).status, 400);
    assert.equal(files.size, 0);
});

test('failed course creation rolls back its new image', async t => {
    const { request, files } = await serve(t);
    mock.method(Course.prototype, 'save', async () => { throw new Error('Database unavailable'); });
    assert.equal((await request(undefined, { body: form() })).status, 500);
    assert.equal(files.size, 0);
});

test('replacing an image deletes the previous image only after a successful update', async t => {
    const { request, files } = await serve(t);
    files.set(location(oldImage), png);
    const doc = new Course({ _id: courseId, title: 'Guitar', image: oldImage });
    mock.method(Course, 'findById', () => query(doc));
    mock.method(Course, 'findOneAndUpdate', async (filter, data, options) => {
        assert.equal(filter.image, oldImage); assert.ok(files.has(location(oldImage)));
        assert.ok(files.has(location(data.image))); assert.equal(options.runValidators, true);
        doc.image = data.image; return doc;
    });
    const result = await request(`/api/courses/${courseId}`, { method: 'PUT', body: form({}) });
    assert.equal(result.status, 200); const course = await result.json();
    assert.notEqual(course.image, oldImage); assert.equal(files.has(location(oldImage)), false);
    assert.deepEqual(files.get(location(course.image)), png); assert.equal(files.size, 1);
});

test('failed or conflicting image replacement retains the old image and removes the new file', async t => {
    const { request, files } = await serve(t);
    files.set(location(oldImage), png);
    const doc = new Course({ _id: courseId, title: 'Guitar', image: oldImage });
    mock.method(Course, 'findById', () => query(doc));
    mock.method(Course, 'findOneAndUpdate', async () => { throw new Error('Database unavailable'); });
    assert.equal((await request(`/api/courses/${courseId}`, { method: 'PUT', body: form({}) })).status, 500);
    assert.equal(files.size, 1); assert.ok(files.has(location(oldImage)));
    mock.method(Course, 'findOneAndUpdate', async () => null);
    assert.equal((await request(`/api/courses/${courseId}`, { method: 'PUT', body: form({}) })).status, 409);
    assert.equal(files.size, 1); assert.ok(files.has(location(oldImage)));
});

test('legacy courses can receive an image and JSON lesson updates cannot clear or forge image paths', async t => {
    const { request, files } = await serve(t);
    const doc = new Course({ _id: courseId, title: 'Guitar' });
    mock.method(Course, 'findById', () => query(doc));
    mock.method(Course, 'findOneAndUpdate', async (filter, data) => { assert.deepEqual(filter.image, { $in: ['', null] }); doc.image = data.image; return doc; });
    const added = await request(`/api/courses/${courseId}`, { method: 'PUT', body: form({}) });
    assert.equal(added.status, 200); assert.equal(files.size, 1);
    const image = (await added.json()).image;
    mock.method(Course, 'findByIdAndUpdate', (id, data) => {
        assert.equal(data.image, undefined); assert.ok(Array.isArray(data.lessons));
        return query({ _id: id, image, ...data });
    });
    const edited = await request(`/api/courses/${courseId}`, { method: 'PUT', body: { lessons: [{ title: 'Bài 1' }], image: '' } });
    assert.equal(edited.status, 200); assert.equal((await edited.json()).image, image);
    assert.ok(files.has(location(image)));
});

test('course deletion removes its image while refused deletion leaves it intact', async t => {
    const { request, files } = await serve(t);
    files.set(location(oldImage), png);
    const doc = new Course({ _id: courseId, title: 'Guitar', image: oldImage });
    mock.method(Course, 'findById', () => query(doc));
    mock.method(Class, 'countDocuments', async () => 1);
    mock.method(Enrollment, 'countDocuments', async () => 0);
    mock.method(Course, 'findByIdAndDelete', () => query(doc));
    assert.equal((await request(`/api/courses/${courseId}`, { method: 'DELETE' })).status, 400);
    assert.ok(files.has(location(oldImage)));
    mock.method(Class, 'countDocuments', async () => 0);
    assert.equal((await request(`/api/courses/${courseId}`, { method: 'DELETE' })).status, 200);
    assert.equal(files.size, 0);
});

test('image cleanup refuses arbitrary paths and public APIs return the saved image', async t => {
    const { request } = await serve(t);
    const remove = fs.unlink;
    for (const url of ['/uploads/course-images/../../private.png', '/uploads/avatar.png', 'https://example.com/a.jpg', null]) await images.remove(url);
    assert.equal(remove.mock.callCount(), 0);
    const course = { _id: courseId, title: 'Guitar', image: oldImage };
    mock.method(Course, 'find', () => ({ populate() { return this; }, sort() { return this; }, lean: async () => [course] }));
    mock.method(Course, 'findById', () => query(course));
    assert.equal((await (await request('/api/courses', { method: 'GET', role: null })).json())[0].image, oldImage);
    assert.equal((await (await request(`/api/courses/${courseId}`, { method: 'GET', role: null })).json()).image, oldImage);
});

test('course teacher selection stores a validated account ID and canonical name, never a typed name', async t => {
    const { request, files } = await serve(t);
    const teacher = { _id: 'a'.repeat(24), name: 'Giảng viên An' };
    mock.method(User, 'findOne', filter => { assert.equal(filter.role, 'teacher'); return query(filter._id === teacher._id ? teacher : null); });
    const response = await request(undefined, { body: form({ title: 'Guitar', teacherId: teacher._id, teacherName: 'Forged name' }) });
    assert.equal(response.status, 201); const saved = await response.json();
    assert.equal(saved.teacherId, teacher._id); assert.equal(saved.teacherName, teacher.name); assert.equal(files.size, 1);
});

test('invalid course teachers cannot write files; partial course edits can preserve, replace or clear assignment', async t => {
    const { request, files } = await serve(t);
    const teacherId = 'a'.repeat(24);
    mock.method(User, 'findOne', filter => query(filter._id === teacherId && filter.role === 'teacher' ? { _id: teacherId, name: 'An' } : null));
    for (const fields of [{ teacherId: 'bad' }, { teacherId: 'b'.repeat(24) }, { teacherName: 'Free text' }]) {
        assert.equal((await request(undefined, { body: form({ title: 'Guitar', ...fields }) })).status, 400); assert.equal(files.size, 0);
    }
    let update;
    mock.method(Course, 'findByIdAndUpdate', (id, data) => { update = data; return query({ _id: id, ...data }); });
    const edit = body => request(`/api/courses/${courseId}`, { method: 'PUT', body });
    assert.equal((await edit({ teacherId })).status, 200); assert.equal(update.teacherName, 'An'); assert.equal(String(update.teacherId), teacherId);
    assert.equal((await edit({ duration: '4 tháng' })).status, 200); assert.equal(Object.hasOwn(update, 'teacherId'), false);
    assert.equal((await edit({ teacherName: 'Forged name' })).status, 400);
    assert.equal((await edit({ teacherId: '' })).status, 200); assert.equal(update.teacherId, null); assert.equal(update.teacherName, '');
});
