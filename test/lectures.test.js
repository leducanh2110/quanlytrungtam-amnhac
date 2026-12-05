const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const Course = require('../src/modules/courses/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const User = require('../src/modules/users/model.js');
const L = require('../src/modules/lectures/storage.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const ids = { admin: '1'.repeat(24), student: '2'.repeat(24), teacher: '3'.repeat(24), other: '4'.repeat(24), course: '5'.repeat(24), chapter: '6'.repeat(24), chapter2: '7'.repeat(24), lesson: '8'.repeat(24), enrollment: '9'.repeat(24) };
const query = data => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, then(resolve, reject) { return Promise.resolve(data).then(resolve, reject); } });
const originalEnv = { ...process.env };
afterEach(() => { mock.restoreAll(); process.env = { ...originalEnv }; });
const courseDoc = () => new Course({ _id: ids.course, title: 'Guitar tự học', onlineFormats: ['self_paced'],
    chapters: [{ _id: ids.chapter, title: 'Khởi đầu' }, { _id: ids.chapter2, title: 'Luyện tập' }],
    lessons: [{ _id: ids.lesson, title: 'Hợp âm', chapterId: ids.chapter, videoUrl: 'https://example.com/old.mp4' }] });
async function setup(t, existingCourse) {
    process.env.JWT_SECRET = 'lecture-fixture-secret-only';
    const doc = existingCourse || courseDoc(); let saves = 0, authorized = true, version = 0;
    if (!existingCourse) doc.save = async options => { await doc.validate(options); saves++; return doc; };
    mock.method(Course, 'findById', id => query(String(id) === ids.course ? doc : null));
    const enrollment = { _id: ids.enrollment, course: ids.course, student: ids.student, enrollmentType: 'online_self_paced', status: 'confirmed', activatedAt: new Date() };
    mock.method(Enrollment, 'findOne', filter => {
        assert.equal(filter.enrollmentType, 'online_self_paced'); assert.equal(filter.status, 'confirmed'); assert.deepEqual(filter.activatedAt, { $ne: null });
        return query(authorized && filter.student === ids.student && String(filter.course) === ids.course ? enrollment : null);
    });
    mock.method(User, 'findById', id => query(Object.entries(ids).filter(([role]) => ['admin', 'student', 'teacher', 'other'].includes(role)).map(([role, value]) => ({ _id: value, role: role === 'other' ? 'student' : role, studentSince: new Date(0), authVersion: version, name: role })).find(user => user._id === String(id))));
    const app = express(); app.use(express.json()); app.use('/api/lectures', require('../src/modules/lectures/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const request = (url, { role = 'admin', method = 'GET', body, headers = {} } = {}) => fetch(`http://127.0.0.1:${server.address().port}/api/lectures${url}`, {
        method, headers: { ...(role ? { Authorization: `Bearer ${jwt.sign({ id: ids[role], version }, process.env.JWT_SECRET)}` } : {}), ...(!(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers },
        ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}),
    });
    const fixtures = new Set();
    t.after(async () => { for (const filename of fixtures) await L.remove(filename); });
    const privateVideo = async () => {
        const filename = `${randomUUID()}.mp4`; await fs.mkdir(L.directory, { recursive: true }); await fs.writeFile(L.location(filename), 'video-fixture-bytes'); fixtures.add(filename);
        doc.lessons[0].videoFile = { filename, originalName: 'lesson.mp4', mimeType: 'video/mp4', size: 19 };
        return filename;
    };
    const uploadBody = (name = 'lesson.mp4', mime = 'video/mp4', title = 'Video mới') => {
        const data = new FormData(); data.append('title', title); data.append('video', new Blob(['video-fixture'], { type: mime }), name); return data;
    };
    return { request, doc, saves: () => saves, enrollment, revoke: () => { authorized = false; }, revokeSession: () => { version++; }, privateVideo, uploadBody, fixtures };
}
const admin = `/admin/courses/${ids.course}`, chapter = `${admin}/chapters/${ids.chapter}`, lesson = `${admin}/lessons/${ids.lesson}`;
const media = `/courses/${ids.course}/lessons/${ids.lesson}`;

test('lecture management is admin-only and validates IDs before upload or database access', async t => {
    const { request, saves } = await setup(t);
    assert.equal((await request(admin, { role: null })).status, 401);
    for (const role of ['student', 'teacher']) {
        assert.equal((await request(admin, { role })).status, 403);
        assert.equal((await request(`${chapter}/lessons`, { role, method: 'POST' })).status, 403);
    }
    assert.equal((await request('/admin/courses/bad/chapters', { method: 'POST', body: { title: 'Bad' } })).status, 400);
    assert.equal(saves(), 0);
});

test('chapters can be created, renamed and reordered; nonempty chapters cannot be deleted', async t => {
    const { request, doc } = await setup(t);
    let response = await request(`${admin}/chapters`, { method: 'POST', body: { title: '  Chương mới  ' } });
    assert.equal(response.status, 201); assert.equal((await response.json()).chapters[2].title, 'Chương mới');
    response = await request(chapter, { method: 'PATCH', body: { title: 'Nền tảng' } });
    assert.equal(response.status, 200); assert.equal(doc.chapters[0].title, 'Nền tảng');
    assert.equal((await request(`${chapter}/move`, { method: 'POST', body: { direction: 'down' } })).status, 200);
    assert.equal(String(doc.chapters[1]._id), ids.chapter);
    assert.equal((await request(chapter, { method: 'DELETE' })).status, 409);
    assert.equal((await request(`${admin}/chapters/${ids.chapter2}`, { method: 'DELETE' })).status, 200);
    assert.equal(doc.chapters.length, 2);
});

test('titles, parent chapters and self-paced format are validated', async t => {
    const { request, doc, saves } = await setup(t);
    for (const title of ['', ' '.repeat(4), 'a'.repeat(151), {}]) assert.equal((await request(`${admin}/chapters`, { method: 'POST', body: { title } })).status, 400);
    assert.equal((await request(`${admin}/chapters/${ids.other}`, { method: 'PATCH', body: { title: 'Foreign' } })).status, 404);
    doc.onlineFormats = ['group'];
    assert.equal((await request(`${admin}/chapters`, { method: 'POST', body: { title: 'Wrong mode' } })).status, 400);
    assert.equal(saves(), 0);
});

test('adding a chapter to a self-paced course preserves its legacy formats', async t => {
    const doc = Course.hydrate({ _id: ids.course, __v: 0, title: 'Guitar cổ điển', slug: 'guitar-co-dien',
        onlineFormats: ['self_paced', 'group'], chapters: [], lessons: [] });
    const { request } = await setup(t, doc);
    const write = mock.method(Course.collection, 'updateOne', async () => ({ matchedCount: 1, modifiedCount: 1 }));
    const response = await request(`${admin}/chapters`, { method: 'POST', body: { title: 'Chương 1' } });
    assert.equal(response.status, 201, await response.clone().text());
    assert.equal((await response.json()).chapters[0].title, 'Chương 1');
    assert.equal(write.mock.callCount(), 1);
    const [filter, update] = write.mock.calls[0].arguments;
    assert.equal(filter.__v, 0);
    assert.equal(Object.hasOwn(update.$set || {}, 'onlineFormats'), false);
    assert.deepEqual([...doc.onlineFormats], ['self_paced', 'group']);
});

test('uploading video creates a stable lesson in the selected chapter without exposing its disk path', async t => {
    const { request, doc, uploadBody, fixtures } = await setup(t);
    const name = 'giang tấu.MOV';
    const response = await request(`${chapter}/lessons`, { method: 'POST', body: uploadBody(name, 'video/quicktime') });
    assert.equal(response.status, 201); assert.equal(doc.lessons.length, 2);
    const uploaded = doc.lessons[1]; fixtures.add(uploaded.videoFile.filename);
    assert.equal(uploaded.videoFile.originalName, name);
    assert.equal(String(uploaded.chapterId), ids.chapter); assert.equal(uploaded.title, 'Video mới');
    assert.equal(await fs.readFile(L.location(uploaded.videoFile.filename), 'utf8'), 'video-fixture');
    const text = await response.text(); assert.equal(text.includes(uploaded.videoFile.filename), false); assert.match(text, /hasUploadedVideo/);
    uploaded.videoFile.originalName = Buffer.from(name).toString('latin1');
    let outline = await (await request(admin)).json();
    assert.equal(outline.chapters[0].lessons[1].originalName, name);
    uploaded.videoFile.originalName = 'Café.MOV';
    outline = await (await request(admin)).json();
    assert.equal(outline.chapters[0].lessons[1].originalName, 'Café.MOV');
});

test('invalid video uploads and failed saves leave no uploaded file behind', async t => {
    const { request, uploadBody, fixtures } = await setup(t);
    assert.equal((await request(`${chapter}/lessons`, { method: 'POST', body: uploadBody('bad.html', 'text/html') })).status, 400);
    assert.equal((await request(`${chapter}/lessons`, { method: 'POST', body: {} })).status, 400);
    const before = new Set(await fs.readdir(L.directory));
    assert.equal((await request(`${chapter}/lessons`, { method: 'POST', body: uploadBody('valid.mp4', 'video/mp4', '') })).status, 400);
    const after = await fs.readdir(L.directory);
    const left = after.filter(filename => !before.has(filename)); left.forEach(filename => fixtures.add(filename));
    assert.deepEqual(left, []);
});

test('moving and editing a legacy lesson preserve its ID and existing progress references', async t => {
    const { request, doc } = await setup(t);
    doc.lessons[0].chapterId = null;
    let response = await request(admin); assert.equal((await response.json()).chapters[0]._id, 'legacy');
    response = await request(lesson, { method: 'PATCH', body: { title: 'Đổi tên', chapterId: ids.chapter2 } });
    assert.equal(response.status, 200); assert.equal(String(doc.lessons[0]._id), ids.lesson);
    assert.equal(String(doc.lessons[0].chapterId), ids.chapter2); assert.equal(doc.lessons[0].videoUrl, 'https://example.com/old.mp4');
});

test('lesson ordering is scoped to its chapter and duplicate reorder at a boundary is harmless', async t => {
    const { request, doc } = await setup(t);
    doc.lessons.push({ _id: ids.other, title: 'Other chapter', chapterId: ids.chapter2 }, { _id: ids.admin, title: 'Next lesson', chapterId: ids.chapter });
    assert.equal((await request(`${lesson}/move`, { method: 'POST', body: { direction: 'down' } })).status, 200);
    assert.deepEqual(doc.lessons.map(item => String(item._id)), [ids.admin, ids.other, ids.lesson]);
    assert.equal((await request(`${lesson}/move`, { method: 'POST', body: { direction: 'down' } })).status, 200);
    assert.deepEqual(doc.lessons.map(item => String(item._id)), [ids.admin, ids.other, ids.lesson]);
});

test('replacing video preserves the lesson ID, removes the old file, and deletion removes the new file', async t => {
    const { request, doc, privateVideo, uploadBody, fixtures } = await setup(t);
    const previous = await privateVideo();
    assert.equal((await request(`${lesson}/video`, { method: 'PUT', body: uploadBody() })).status, 200);
    const current = doc.lessons[0].videoFile.filename; fixtures.add(current);
    assert.notEqual(current, previous); assert.equal(String(doc.lessons[0]._id), ids.lesson);
    await assert.rejects(fs.access(L.location(previous)), { code: 'ENOENT' });
    assert.equal((await request(lesson, { method: 'DELETE' })).status, 200);
    assert.equal(doc.lessons.length, 0); await assert.rejects(fs.access(L.location(current)), { code: 'ENOENT' });
});

test('course outlines are limited to the owners activated self-paced registrations', async t => {
    const { request, privateVideo, revoke } = await setup(t);
    const filename = await privateVideo();
    assert.equal((await request(`/courses/${ids.course}`, { role: 'other' })).status, 403);
    assert.equal((await request(`/courses/${ids.course}`, { role: 'teacher' })).status, 403);
    const response = await request(`/courses/${ids.course}`, { role: 'student' });
    assert.equal(response.status, 200); const data = await response.json(); assert.equal(data.enrollmentId, ids.enrollment);
    assert.equal(JSON.stringify(data).includes(filename), false);
    revoke(); assert.equal((await request(`/courses/${ids.course}`, { role: 'student' })).status, 403);
});

test('student course listing includes multiple self-paced courses and activation state, excludes deleted courses', async t => {
    const { request } = await setup(t);
    mock.method(Enrollment, 'find', filter => {
        assert.equal(filter.enrollmentType, 'online_self_paced'); assert.equal(filter.student, ids.student); assert.equal(filter.status, 'confirmed');
        return query([{ _id: ids.enrollment, course: { _id: ids.course, title: 'One' }, status: 'confirmed', activatedAt: new Date() }, { _id: ids.other, course: { _id: ids.other, title: 'Two' }, status: 'confirmed' }, { course: null }]);
    });
    const response = await request('/mine', { role: 'student' }); const data = await response.json();
    assert.equal(data.length, 2); assert.equal(data[0].canStudy, true); assert.equal(data[1].canStudy, false);
});

test('video streams require a scoped HttpOnly cookie, support seeking, and check enrollment on every range', async t => {
    const { request, privateVideo, revoke, revokeSession } = await setup(t); await privateVideo();
    assert.equal((await request(`${media}/video`, { role: null })).status, 401);
    assert.equal((await request(`${media}/playback`, { method: 'POST', role: 'other' })).status, 403);
    const grant = await request(`${media}/playback`, { method: 'POST', role: 'student' });
    assert.equal(grant.status, 200); const header = grant.headers.get('set-cookie');
    assert.match(header, /HttpOnly/); assert.match(header, /SameSite=Lax/); assert.match(header, new RegExp(`Path=/api/lectures${media}/video`));
    const cookie = header.split(';')[0]; const url = (await grant.json()).url.replace('/api/lectures', '');
    const response = await request(url, { role: null, headers: { Cookie: cookie, Range: 'bytes=0-4' } });
    assert.equal(response.status, 206); assert.equal(await response.text(), 'video'); assert.match(response.headers.get('cache-control'), /private, no-store/);
    assert.equal((await request(url.replace(ids.lesson, ids.other), { role: null, headers: { Cookie: cookie } })).status, 401);
    const token = cookie.slice(cookie.indexOf('=') + 1);
    assert.equal((await request(admin, { role: null, headers: { Authorization: `Bearer ${token}` } })).status, 401, 'Playback tokens cannot authenticate normal APIs');
    revoke(); assert.equal((await request(url, { role: null, headers: { Cookie: cookie, Range: 'bytes=5-' } })).status, 403);
    revokeSession(); assert.equal((await request(url, { role: null, headers: { Cookie: cookie } })).status, 401);
});

test('admin can preview video and invalid private paths cannot escape the video directory', async t => {
    const { request, privateVideo, doc } = await setup(t); await privateVideo();
    const grant = await request(`${media}/playback`, { method: 'POST' }); assert.equal(grant.status, 200);
    const cookie = grant.headers.get('set-cookie').split(';')[0];
    doc.lessons[0].videoFile.filename = '../package.json';
    assert.equal((await request(`${media}/video`, { role: null, headers: { Cookie: cookie } })).status, 404);
});

test('concurrent course updates produce a recoverable conflict', async t => {
    const { request, doc } = await setup(t);
    doc.save = async () => { const error = new Error('Concurrent write'); error.name = 'VersionError'; throw error; };
    assert.equal((await request(`${admin}/chapters`, { method: 'POST', body: { title: 'Race' } })).status, 409);
});
