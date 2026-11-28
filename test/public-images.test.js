const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const sharp = require('sharp');
const path = require('node:path');
const { Readable } = require('node:stream');
const { S3Client } = require('@aws-sdk/client-s3');
const store = require('../src/shared/storage/objects.js');
const images = require('../src/shared/storage/public-images.js');
const paths = require('../src/config/paths.js');
const environment = { ...process.env };
const file = '/course-images/11111111-1111-4111-8111-111111111111.png';
afterEach(() => { images.clear(); store.close(); mock.restoreAll(); process.env = { ...environment }; });
const fixture = () => sharp({ create: { width: 1600, height: 900, channels: 3, background: '#345747' } }).png().toBuffer();
async function serve(t, privateMaterial = false) {
    process.env.FILE_STORAGE = 'local';
    const app = express();
    app.use('/uploads', (req, res, next) => { res.locals.privateMaterial = privateMaterial; next(); }, images.middleware,
        (_req, res) => res.status(418).json({ original: true }));
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
    return (url = `/uploads${file}?w=640&format=webp`, options) => fetch(`http://127.0.0.1:${server.address().port}${url}`, options);
}

test('public image variants resize to WebP and use conditional browser/CDN caching', async t => {
    const original = await fixture(); const read = mock.method(store, 'imageBytes', async () => original);
    const request = await serve(t); const response = await request();
    assert.equal(response.status, 200); assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.match(response.headers.get('cache-control'), /public.*immutable/);
    assert.match(response.headers.get('vercel-cdn-cache-control'), /s-maxage=604800/);
    const output = Buffer.from(await response.arrayBuffer()), info = await sharp(output).metadata();
    assert.equal(info.width, 640); assert.equal(info.height, 360); assert.equal(info.format, 'webp');
    assert.ok(output.length < original.length);
    assert.equal((await request(undefined, { headers: { 'If-None-Match': response.headers.get('etag'), 'Cache-Control': 'max-age=0' } })).status, 304);
    const head = await request(undefined, { method: 'HEAD' }); assert.equal(head.status, 200); assert.equal((await head.text()).length, 0);
    assert.equal(read.mock.callCount(), 1);
});

test('concurrent sizes share one source read and cache hits avoid B2 and re-encoding', async t => {
    const read = mock.method(store, 'imageBytes', async () => fixture());
    const request = await serve(t);
    for (const response of await Promise.all(Array.from({ length: 5 }, (_, i) => request(`/uploads${file}?w=${i % 2 ? 320 : 640}&format=webp`)))) {
        assert.equal(response.status, 200); await response.arrayBuffer();
    }
    assert.equal(read.mock.callCount(), 1);
});

test('image bursts bound simultaneous source reads and refuse excess work without caching errors', async t => {
    const original = await fixture(); let release, active = 0, peak = 0;
    const gate = new Promise(resolve => { release = resolve; });
    mock.method(store, 'imageBytes', async () => {
        active++; peak = Math.max(peak, active);
        try { await gate; return original; } finally { active--; }
    });
    const request = await serve(t);
    const requests = Array.from({ length: 20 }, (_, index) => request(`/uploads/course-images/00000000-0000-4000-8000-${String(index).padStart(12, '0')}.png?w=640&format=webp`));
    let timer;
    try {
        const refused = await new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(new Error('Image queue must reject excess work')), 3000);
            for (const pending of requests) pending.then(response => { if (response.status === 503) resolve(response); }).catch(reject);
        });
        assert.match(refused.headers.get('cache-control'), /no-store/);
    } finally { clearTimeout(timer); release(); }
    const responses = await Promise.all(requests);
    assert.equal(peak, 2);
    for (const response of responses) { assert.ok([200, 503].includes(response.status)); await response.arrayBuffer(); }
    assert.equal(active, 0);
});

test('paid paths, legacy private aliases and untransformed original URLs cannot enter public image cache', async t => {
    const read = mock.method(store, 'imageBytes', () => assert.fail('Must not read private content'));
    const request = await serve(t, true);
    assert.equal((await request()).status, 418);
    const publicRequest = await serve(t);
    for (const url of [`/uploads${file}`, '/uploads/material-files/secret.png?w=640', '/uploads/secret.pdf?w=640',
        '/uploads/about/not-managed.png?w=640', '/uploads/../private/course-videos/video.mp4?w=640']) {
        assert.notEqual((await publicRequest(url)).status, 200);
    }
    assert.equal(read.mock.callCount(), 0);
});

test('invalid sizes, missing images and decode/provider failures are not cached or exposed', async t => {
    const request = await serve(t);
    let source = null;
    mock.method(store, 'imageBytes', async () => { if (source instanceof Error) throw source; return source; });
    for (const query of ['w=123', 'w=9999999', 'w=640&w=320', 'w=640&format=svg']) {
        assert.equal((await request(`/uploads${file}?${query}`)).status, 400);
    }
    assert.equal((await request()).status, 404);
    source = Object.assign(new Error('private-fixture-key'), { status: 503 });
    const error = await request(); assert.equal(error.status, 503); assert.match(error.headers.get('cache-control'), /no-store/);
    assert.equal((await error.text()).includes('private-fixture-key'), false);
    source = Buffer.from('invalid image');
    assert.equal((await request()).status, 422);
    source = await fixture(); assert.equal((await request()).status, 200, 'errors must not poison the cache');
});

test('B2 public image reader performs one bounded GET, never reads private object keys or exposes provider errors', async () => {
    Object.assign(process.env, { FILE_STORAGE: 'b2', B2_KEY_ID: 'fixture', B2_APPLICATION_KEY: 'fixture',
        B2_BUCKET_NAME: 'fixture', B2_REGION: 'us-east-005', B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com' });
    const original = await fixture();
    let unavailable = false;
    const send = mock.method(S3Client.prototype, 'send', async (command, options) => {
        if (unavailable) throw Object.assign(new Error('private-fixture'), { $metadata: { httpStatusCode: 403 } });
        assert.equal(command.constructor.name, 'GetObjectCommand');
        assert.ok(options.abortSignal instanceof AbortSignal);
        return { ContentLength: original.length, Body: Readable.from([original]) };
    });
    assert.deepEqual(await store.imageBytes(path.join(paths.uploads, file)), original);
    assert.equal(send.mock.callCount(), 1);
    await assert.rejects(store.imageBytes(path.join(paths.private, 'material-files/secret.png')), error => error.status === 503);
    unavailable = true;
    await assert.rejects(store.imageBytes(path.join(paths.uploads, file)), error => error.status === 503 && !error.message.includes('private-fixture'));
});

test('large legacy teacher portraits downsample without exceeding the decoder pixel limit', async t => {
    // Matches the 7008x4672 portrait size observed in the deployed About page.
    const original = await sharp({ create: { width: 7008, height: 4672, channels: 3, background: '#345747' } }).jpeg().toBuffer();
    mock.method(store, 'imageBytes', async () => original);
    const request = await serve(t);
    const response = await request(`/uploads${file}?w=320&format=webp`);
    assert.equal(response.status, 200);
    const output = Buffer.from(await response.arrayBuffer());
    assert.equal((await sharp(output).metadata()).width, 320);
    assert.ok(output.length < original.length / 10);
});

test('public image query cannot bypass authentication on a legacy private material alias', async t => {
    process.env.FILE_STORAGE = 'local';
    mock.method(require('../src/modules/materials/model.js'), 'findOne', () => ({ select: async () => ({ course: 'private-course', status: 'active' }) }));
    const read = mock.method(store, 'imageBytes', () => assert.fail('Private image must not be processed'));
    const app = require('../src/app.js').createApp();
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
    const response = await fetch(`http://127.0.0.1:${server.address().port}/uploads${file}?w=640&format=webp`);
    assert.equal(response.status, 401); assert.equal(response.headers.get('vercel-cdn-cache-control'), null);
    assert.equal(read.mock.callCount(), 0);
});

test('B2 source reads reject oversized image streams before decoding', async () => {
    Object.assign(process.env, { FILE_STORAGE: 'b2', B2_KEY_ID: 'fixture', B2_APPLICATION_KEY: 'fixture',
        B2_BUCKET_NAME: 'fixture', B2_REGION: 'us-east-005', B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com' });
    const body = Readable.from([Buffer.from('fixture')]);
    mock.method(S3Client.prototype, 'send', async () => ({ ContentLength: 11 * 1024 * 1024, Body: body }));
    await assert.rejects(store.imageBytes(path.join(paths.uploads, file)), error => error.status === 503);
    assert.equal(body.destroyed, true);
});

test('frontend image URLs only optimize managed public images, not signed/paid/external URLs', async () => {
    const { imageSources } = await import('../frontend/src/lib/images.js');
    const publicFile = `/uploads${file}`;
    assert.match(imageSources(publicFile).src, /\?w=960&format=webp$/);
    assert.equal(imageSources(publicFile).srcSet.split(', ').length, 5);
    for (const src of ['/api/materials/one/download', '/private/material-files/one.pdf', 'https://example.test/image.png?token=fixture', 'blob:fixture']) {
        assert.deepEqual(imageSources(src), { src });
    }
});
