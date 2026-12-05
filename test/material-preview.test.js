const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const Material = require('../src/modules/materials/model.js');
const User = require('../src/modules/users/model.js');
const access = require('../src/modules/enrollments/access.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');
const id = '1'.repeat(24), course = '2'.repeat(24);
const query = data => ({ select() { return this; }, populate() { return this; }, then(resolve, reject) { return Promise.resolve(data).then(resolve, reject); } });
afterEach(() => mock.restoreAll());

async function setup(t, overrides = {}, extension = 'pdf') {
    const filename = `preview-test-${randomUUID()}.${extension}`;
    const file = path.resolve(__dirname, '../uploads', filename);
    const bytes = Buffer.from('%PDF-1.4\nTest course material\n%%EOF\n');
    await fs.writeFile(file, bytes);
    t.after(() => fs.unlink(file));
    const material = { _id: id, title: 'Material', originalName: 'Bản nhạc.pdf', fileUrl: `/uploads/${filename}`, fileType: 'pdf', course, status: 'active', ...overrides };
    mock.method(Material, 'findById', () => query(material));
    mock.method(User, 'findById', () => query({ _id: id, role: 'student', studentSince: new Date(0), name: 'Student', email: 'student@example.com' }));
    mock.method(jwt, 'verify', () => ({ id }));
    const permit = mock.method(access, 'courseAccess', async () => true);
    const app = express(); app.use('/api/materials', require('../src/modules/materials/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const request = (suffix = 'preview', { auth = true, headers = {}, materialId = id } = {}) => fetch(`http://127.0.0.1:${server.address().port}/api/materials/${materialId}/${suffix}`, {
        headers: { ...(auth ? { Authorization: 'Bearer fixture' } : {}), ...headers },
    });
    return { request, material, bytes, permit };
}

test('PDF preview is authenticated, inline, private and retains the original Unicode filename', async t => {
    const { request, bytes, permit } = await setup(t);
    assert.equal((await request('preview', { auth: false })).status, 401);
    const response = await request();
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^application\/pdf/);
    assert.match(response.headers.get('content-disposition'), /^inline;.*filename\*=UTF-8''/);
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    assert.match(response.headers.get('vary'), /Authorization/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    assert.equal(permit.mock.calls[0].arguments[2], course);
    const download = await request('download');
    assert.match(download.headers.get('content-disposition'), /^attachment;/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
});

test('preview and download stream private B2 PDFs through the authorized API', async t => {
    const { request, bytes, permit } = await setup(t, { fileUrl: '/private/material-files/fixture.pdf' });
    const previous = { ...process.env };
    t.after(() => { process.env = previous; });
    Object.assign(process.env, { FILE_STORAGE: 'b2', B2_KEY_ID: 'fixture', B2_APPLICATION_KEY: 'fixture',
        B2_BUCKET_NAME: 'fixture', B2_REGION: 'us-east-005', B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com' });
    mock.method(require('@aws-sdk/s3-request-presigner'), 'getSignedUrl', () => assert.fail('Material requests must stay on the API origin'));
    const send = mock.method(require('@aws-sdk/client-s3').S3Client.prototype, 'send', async command => {
        assert.equal(command.input.Key, 'private/material-files/fixture.pdf');
        if (command.constructor.name === 'HeadObjectCommand') return { ContentLength: bytes.length };
        assert.equal(command.constructor.name, 'GetObjectCommand');
        if (command.input.Range) {
            assert.equal(command.input.Range, 'bytes=0-3');
            return { ContentLength: 4, ContentRange: `bytes 0-3/${bytes.length}`, Body: require('node:stream').Readable.from([bytes.subarray(0, 4)]) };
        }
        return { ContentLength: bytes.length, Body: require('node:stream').Readable.from([bytes]) };
    });
    for (const [action, disposition] of [['preview', 'inline'], ['download', 'attachment']]) {
        const response = await request(action);
        assert.equal(response.status, 200);
        assert.equal(response.headers.has('location'), false);
        assert.equal(response.headers.get('content-type'), 'application/pdf');
        assert.match(response.headers.get('cache-control'), /private, no-store/);
        assert.ok(response.headers.get('content-disposition').startsWith(disposition));
        assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    }
    const range = await request('preview', { headers: { Range: 'bytes=0-3' } });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get('content-range'), `bytes 0-3/${bytes.length}`);
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), bytes.subarray(0, 4));
    const calls = send.mock.callCount();
    permit.mock.mockImplementation(async (_req, res) => { res.sendStatus(403); return false; });
    assert.equal((await request()).status, 403);
    assert.equal(send.mock.callCount(), calls);
});

test('preview supports byte ranges and unsatisfiable ranges return 416', async t => {
    const { request, bytes } = await setup(t);
    const response = await request('preview', { headers: { Range: 'bytes=0-7' } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-range'), `bytes 0-7/${bytes.length}`);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(0, 8));
    assert.equal((await request('preview', { headers: { Range: 'bytes=9999-' } })).status, 416);
});

test('lost enrollment and overdue tuition block both viewing and downloading', async t => {
    const { request } = await setup(t);
    for (const code of ['NOT_ENROLLED', 'TUITION_OVERDUE']) {
        mock.method(access, 'courseAccess', async (req, res) => { res.status(403).json({ message: 'Access denied', code }); return false; });
        for (const action of ['preview', 'download']) {
            const response = await request(action);
            assert.equal(response.status, 403);
            assert.equal((await response.json()).code, code);
        }
    }
});

test('invalid preview IDs are rejected before database access', async t => {
    const { request } = await setup(t);
    const find = mock.method(Material, 'findById', () => { throw new Error('Must validate first'); });
    assert.equal((await request('preview', { materialId: 'invalid' })).status, 400);
    assert.equal(find.mock.callCount(), 0);
});

test('missing and archived materials are inaccessible to students', async t => {
    const { request, material } = await setup(t);
    material.status = 'archived';
    assert.equal((await request()).status, 404);
    assert.equal((await request('download')).status, 404);
    mock.method(Material, 'findById', () => query(null));
    assert.equal((await request()).status, 404);
});

test('missing files and paths outside uploads cannot be streamed or downloaded', async t => {
    const { request, material } = await setup(t);
    for (const fileUrl of ['/uploads/does-not-exist.pdf', '/uploads/../package.json', '/uploads/..\\package.json', '/package.json', '/uploads/']) {
        material.fileUrl = fileUrl;
        for (const action of ['preview', 'download']) assert.equal((await request(action)).status, 404, fileUrl);
    }
});

test('untrusted HTML and mismatched metadata cannot become inline previews; downloads remain attachments', async t => {
    const { request, material } = await setup(t, { fileType: 'pdf' }, 'html');
    assert.equal((await request()).status, 415);
    const download = await request('download');
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-type'), /application\/octet-stream/);
    assert.match(download.headers.get('content-disposition'), /^attachment;/);
    material.fileType = 'other';
    assert.equal((await request()).status, 415);
});

for (const [extension, fileType, mime] of [['png', 'image', 'image/png'], ['wav', 'audio', 'audio/wav'], ['mp4', 'video', 'video/mp4']]) {
    test(`${fileType} preview returns the correct safe MIME type`, async t => {
        const { request } = await setup(t, { fileType }, extension);
        const response = await request();
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('content-type'), mime);
    });
}
