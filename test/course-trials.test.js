const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('fs/promises');
const { randomUUID } = require('crypto');
const Course = require('../src/modules/courses/model.js');
const User = require('../src/modules/users/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const trials = require('../src/modules/courses/trials.js');
const paid = require('../src/modules/lectures/storage.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const id = '5'.repeat(24), other = '6'.repeat(24);
const adminUrl = `/api/lectures/admin/courses/${id}/trial`;
const publicUrl = `/api/lectures/courses/${id}/trial`;
const query = doc => ({ select() { return this; }, then(resolve, reject) { return Promise.resolve(doc).then(resolve, reject); } });
const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, ...Buffer.from('trial-video-fixture')]);
afterEach(() => mock.restoreAll());

async function setup(t, { existingCourse } = {}) {
    mock.method(require('../src/modules/materials/model.js'), 'exists', async () => false);
    mock.method(require('../src/modules/courses/learning-path.model.js'), 'exists', async () => false);
    const doc = existingCourse || new Course({ _id: id, title: 'Guitar', onlineFormats: ['self_paced'], chapters: [{ title: 'Paid chapter' }], lessons: [{ title: 'Paid lesson' }] });
    let deleted = false;
    if (!existingCourse) doc.save = async options => { await doc.validate(options); return doc; };
    mock.method(Course, 'findById', value => query(!deleted && value === id ? doc : null));
    mock.method(Course, 'findByIdAndDelete', () => { deleted = true; return query(doc); });
    mock.method(Enrollment, 'countDocuments', async () => 0);
    mock.method(Enrollment, 'countDocuments', async () => 0);
    mock.method(require('jsonwebtoken'), 'verify', role => ({ id: role }));
    mock.method(User, 'findById', role => query({ _id: role, role, studentSince: new Date(0) }));
    const app = express(); app.use(express.json());
    app.use('/api/lectures', require('../src/modules/lectures/routes.js'));
    app.use('/api/courses', require('../src/modules/courses/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    const request = (url = adminUrl, { role = 'admin', method = 'GET', body, headers = {} } = {}) => fetch(`http://127.0.0.1:${server.address().port}${url}`, {
        method, headers: { ...(role ? { Authorization: `Bearer ${role}` } : {}), ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...headers },
        ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }),
    });
    await fs.mkdir(trials.directory, { recursive: true });
    const before = new Set(await fs.readdir(trials.directory));
    const newFiles = async () => (await fs.readdir(trials.directory)).filter(file => !before.has(file));
    t.after(async () => {
        server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
        for (const file of await newFiles()) await trials.remove(file);
    });
    return { doc, request, newFiles };
}
function upload({ name = 'trial.webm', type = 'video/webm', bytes = webm, title = 'Bài học đầu tiên' } = {}) {
    const body = new FormData(); body.append('title', title); body.append('video', new Blob([bytes], { type }), name); return body;
}

test('trial management is admin-only and validates IDs/course before writing a file', async t => {
    const { request, newFiles } = await setup(t);
    for (const role of [null, 'teacher', 'student']) for (const method of ['GET', 'PUT', 'DELETE']) {
        const response = await request(adminUrl, { role, method, ...(method === 'PUT' ? { body: upload() } : {}) });
        assert.equal(response.status, role ? 403 : 401);
    }
    assert.equal((await request(adminUrl.replace(id, 'bad'), { method: 'PUT', body: upload() })).status, 400);
    assert.equal((await request(adminUrl.replace(id, other), { method: 'PUT', body: upload() })).status, 404);
    assert.deepEqual(await newFiles(), []);
});

test('a trial upload is separate from paid lessons and publishes only a controlled URL', async t => {
    const { request, doc } = await setup(t);
    const name = 'Xương rồng.webm';
    assert.deepEqual(await (await request(publicUrl, { role: null })).json(), { trial: null });
    const response = await request(adminUrl, { method: 'PUT', body: upload({ name }) });
    assert.equal(response.status, 200);
    const admin = await response.json(); assert.equal(admin.trial.originalName, name); assert.equal(admin.trial.size, webm.length);
    assert.equal(doc.trialVideo.originalName, name);
    doc.trialVideo.originalName = Buffer.from(name).toString('latin1');
    assert.equal((await (await request(adminUrl)).json()).trial.originalName, name);
    assert.deepEqual(await fs.readFile(trials.location(doc.trialVideo.filename)), webm);
    const result = await (await request(publicUrl, { role: null })).json();
    assert.deepEqual(Object.keys(result.trial).sort(), ['title', 'updatedAt', 'url']);
    assert.equal(result.trial.title, 'Bài học đầu tiên'); assert.match(result.trial.url, new RegExp(`^${publicUrl}/video\\?v=\\d+$`));
    assert.equal(JSON.stringify(result).includes(doc.trialVideo.filename), false);
    assert.equal(Course.schema.path('trialVideo').options.select, false);
    assert.equal(doc.lessons.length, 1); assert.equal(doc.lessons[0].title, 'Paid lesson'); assert.equal(doc.chapters.length, 1);
});

test('anonymous visitors can play, seek and HEAD a trial but cannot use paid playback', async t => {
    const { request } = await setup(t);
    await request(adminUrl, { method: 'PUT', body: upload() });
    const response = await request(`${publicUrl}/video`, { role: null });
    assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'video/webm');
    assert.equal(response.headers.get('cache-control'), 'no-store'); assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), webm);
    const head = await request(`${publicUrl}/video`, { role: null, method: 'HEAD' });
    assert.equal(head.status, 200); assert.equal(Number(head.headers.get('content-length')), webm.length); assert.equal(await head.text(), '');
    for (const [range, expected] of [['bytes=2-7', webm.subarray(2, 8)], ['bytes=-4', webm.subarray(-4)]]) {
        const partial = await request(`${publicUrl}/video`, { role: null, headers: { Range: range } });
        assert.equal(partial.status, 206); assert.deepEqual(Buffer.from(await partial.arrayBuffer()), expected);
    }
    assert.equal((await request(`${publicUrl}/video`, { role: null, headers: { Range: 'bytes=9999-' } })).status, 416);
    const lesson = `/api/lectures/courses/${id}/lessons/${other}`;
    assert.equal((await request(`${lesson}/video`, { role: null })).status, 401);
    assert.equal((await request(`${lesson}/playback`, { role: null, method: 'POST', body: {} })).status, 401);
});

test('invalid or forged trial uploads are rejected and cleaned up', async t => {
    const { request, newFiles } = await setup(t);
    for (const body of [{}, upload({ name: 'bad.html', type: 'text/html' }), upload({ name: 'bad.mp4' }), upload({ bytes: Buffer.from('<script>bad</script>') }), upload({ bytes: Buffer.alloc(0) }), upload({ title: '' }), upload({ title: 'x'.repeat(151) })]) {
        const result = await request(adminUrl, { method: 'PUT', body });
        assert.equal(result.status, 400, await result.text()); assert.deepEqual(await newFiles(), []);
    }
    const multiple = upload(); multiple.append('video', new Blob([webm], { type: 'video/webm' }), 'second.webm');
    assert.equal((await request(adminUrl, { method: 'PUT', body: multiple })).status, 400); assert.deepEqual(await newFiles(), []);
});

test('MP4 and MOV headers are accepted without reading whole video files into memory', async t => {
    const { request } = await setup(t);
    for (const [name, type, header] of [['trial.mp4', 'video/mp4', 'ftyp'], ['trial.mov', 'video/quicktime', 'moov']]) {
        const bytes = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from(header), Buffer.alloc(16)]);
        assert.equal((await request(adminUrl, { method: 'PUT', body: upload({ name, type, bytes }) })).status, 200);
        assert.equal((await request(`${publicUrl}/video`, { role: null })).headers.get('content-type'), type);
    }
});

test('a MOV trial can be uploaded and removed on a course with legacy formats', async t => {
    const existingCourse = Course.hydrate({ _id: id, __v: 0, slug: 'guitar', title: 'Guitar', onlineFormats: ['self_paced', 'group'] });
    const { request } = await setup(t, { existingCourse });
    const write = mock.method(Course.collection, 'updateOne', async () => ({ matchedCount: 1, modifiedCount: 1 }));
    const bytes = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('moov'), Buffer.alloc(16)]);
    const uploaded = await request(adminUrl, { method: 'PUT', body: upload({ name: 'giang tau.MOV', type: 'video/quicktime', bytes }) });
    assert.equal(uploaded.status, 200, await uploaded.text());
    assert.equal((await request(`${publicUrl}/video`, { role: null })).headers.get('content-type'), 'video/quicktime');
    assert.equal((await request(adminUrl, { method: 'DELETE' })).status, 200);
    assert.equal(write.mock.callCount(), 2);
    assert.equal(write.mock.calls[0].arguments[0].__v, 0);
    assert.equal(write.mock.calls[0].arguments[1].$set.trialVideo.mimeType, 'video/quicktime');
    assert.equal(write.mock.calls[1].arguments[1].$unset.trialVideo, 1);
    for (const { arguments: [, update] } of write.mock.calls) {
        assert.equal(Object.hasOwn(update.$set || {}, 'onlineFormats'), false);
    }
});

test('replacing/removing a trial removes only its previous file and preserves paid content', async t => {
    const { request, doc } = await setup(t);
    await request(adminUrl, { method: 'PUT', body: upload() }); const old = doc.trialVideo.filename;
    await request(adminUrl, { method: 'PUT', body: upload({ title: 'Video mới' }) }); const current = doc.trialVideo.filename;
    assert.notEqual(old, current); await assert.rejects(fs.access(trials.location(old)), { code: 'ENOENT' });
    assert.deepEqual(await fs.readFile(trials.location(current)), webm);
    assert.equal((await request(adminUrl, { method: 'DELETE' })).status, 200);
    await assert.rejects(fs.access(trials.location(current)), { code: 'ENOENT' });
    assert.equal((await request(`${publicUrl}/video`, { role: null })).status, 404);
    assert.deepEqual(await (await request(publicUrl, { role: null })).json(), { trial: null });
    assert.equal(doc.lessons.length, 1); assert.equal((await request(adminUrl, { method: 'DELETE' })).status, 200);
});

test('save failures and concurrency conflicts roll back the new upload and retain the previous file', async t => {
    const { request, doc, newFiles } = await setup(t);
    await request(adminUrl, { method: 'PUT', body: upload() }); const previous = doc.trialVideo.toObject();
    for (const [error, status] of [[new Error('Storage failure'), 500], [Object.assign(new Error('Concurrent update'), { name: 'VersionError' }), 409]]) {
        doc.save = async () => { throw error; };
        const response = await request(adminUrl, { method: 'PUT', body: upload() });
        assert.equal(response.status, status); assert.deepEqual(await newFiles(), [previous.filename]);
        assert.deepEqual(await fs.readFile(trials.location(previous.filename)), webm); doc.trialVideo = previous;
        assert.equal((await request(adminUrl, { method: 'DELETE' })).status, status);
        await fs.access(trials.location(previous.filename)); doc.trialVideo = previous;
    }
});

test('trial streaming cannot resolve private lesson files or paths outside its directory', async t => {
    const { request, doc } = await setup(t);
    const filename = `${randomUUID()}.webm`;
    await fs.mkdir(paid.directory, { recursive: true }); await fs.writeFile(paid.location(filename), webm);
    t.after(() => paid.remove(filename));
    doc.trialVideo = { filename, title: 'Trial', mimeType: 'video/webm', size: webm.length, updatedAt: new Date() };
    assert.equal((await request(`${publicUrl}/video`, { role: null })).status, 404);
    for (const value of ['../../.env', '../course-videos/' + filename, 'C:\\private\\secret.mp4']) assert.throws(() => trials.location(value));
    assert.equal((await request(publicUrl.replace(id, other), { role: null })).status, 404);
});

test('course deletion cleans up its trial only after permitted deletion', async t => {
    const { request, doc } = await setup(t);
    await request(adminUrl, { method: 'PUT', body: upload() }); const filename = doc.trialVideo.filename;
    const counter = mock.method(Enrollment, 'countDocuments', async () => 1);
    assert.equal((await request(`/api/courses/${id}`, { method: 'DELETE' })).status, 400); await fs.access(trials.location(filename));
    counter.mock.mockImplementation(async () => 0);
    assert.equal((await request(`/api/courses/${id}`, { method: 'DELETE' })).status, 200);
    await assert.rejects(fs.access(trials.location(filename)), { code: 'ENOENT' });
});
