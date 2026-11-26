const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { S3Client } = require('@aws-sdk/client-s3');
const store = require('../src/shared/storage/objects.js');
const paths = require('../src/config/paths.js');
const environment = { ...process.env };
const image = path.join(paths.uploads, 'course-images', 'performance-fixture.png');
const privateFile = path.join(paths.private, 'material-files', 'performance-fixture.pdf');
beforeEach(() => Object.assign(process.env, { FILE_STORAGE: 'b2', B2_KEY_ID: 'performance-fixture-key', B2_APPLICATION_KEY: 'performance-fixture-secret',
    B2_BUCKET_NAME: 'performance-fixture-bucket', B2_REGION: 'us-east-005', B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com' }));
afterEach(() => { store.close?.(); mock.restoreAll(); process.env = { ...environment }; });
const response = () => ({ get() {}, removeHeader() {}, set(headers) { this.headers = headers; }, redirect(code, url) { this.code = code; this.url = url; } });

test('P09: repeated public image requests share one client and metadata lookup, but sign each response separately', async () => {
    const clients = new Set(); let heads = 0, signatures = 0;
    mock.method(S3Client.prototype, 'send', function () { clients.add(this); heads++; return Promise.resolve({ ContentLength: 123 }); });
    const destroyed = mock.method(S3Client.prototype, 'destroy', () => {});
    mock.method(require('@aws-sdk/s3-request-presigner'), 'getSignedUrl', async client => { clients.add(client); signatures++; return 'https://fixture.invalid/signed'; });
    for (let i = 0; i < 2; i++) { const res = response(); assert.equal(await store.redirect({}, res, image), true); assert.equal(res.headers['Cache-Control'], 'private, no-store'); }
    assert.equal(clients.size, 1); assert.equal(heads, 1); assert.equal(signatures, 2); assert.equal(destroyed.mock.callCount(), 0);
    store.close(); assert.equal(destroyed.mock.callCount(), 1);
});

test('P09: public metadata expires and is invalidated by upload; private metadata and errors are not cached', async () => {
    let now = Date.now(), heads = 0;
    mock.method(Date, 'now', () => now);
    mock.method(S3Client.prototype, 'send', async command => { if (command.constructor.name === 'HeadObjectCommand') heads++; return { ContentLength: 123 }; });
    await store.remote(image); await store.remote(image); assert.equal(heads, 1);
    now += 61000; await store.remote(image); assert.equal(heads, 2);
    await store.put(image, Buffer.from('image'), 5, 'image/png'); await store.remote(image); assert.equal(heads, 3);
    await store.remote(privateFile); await store.remote(privateFile); assert.equal(heads, 5);
    mock.method(S3Client.prototype, 'send', async () => { throw Object.assign(new Error('performance-fixture-secret'), { name: 'NotFound' }); });
    store.close(); assert.equal(await store.remote(image), null);
    mock.method(S3Client.prototype, 'send', async () => ({ ContentLength: 456 }));
    assert.equal((await store.remote(image)).ContentLength, 456);
});

test('P09: concurrent public lookups coalesce without retaining failures or stale configuration', async () => {
    const releases = [], clients = new Set(); let calls = 0;
    mock.method(S3Client.prototype, 'send', function () { clients.add(this); calls++; return new Promise(resolve => releases.push(resolve)); });
    const requests = [store.remote(image), store.remote(image)];
    await new Promise(resolve => setImmediate(resolve));
    for (const release of releases) release({ ContentLength: 123 });
    await Promise.all(requests); assert.equal(calls, 1);
    process.env.B2_BUCKET_NAME = 'another-fixture-bucket';
    mock.method(S3Client.prototype, 'send', function () { clients.add(this); return Promise.resolve({ ContentLength: 321 }); });
    assert.equal((await store.remote(image)).ContentLength, 321); assert.equal(clients.size, 2);
});

test('P09: cached metadata cannot authorize an unpaid download or leak a provider error', async () => {
    mock.method(S3Client.prototype, 'send', async () => ({ ContentLength: 123 })); await store.remote(image);
    mock.method(S3Client.prototype, 'send', async () => { throw Object.assign(new Error('performance-fixture-secret'), { $metadata: { httpStatusCode: 403 } }); });
    await assert.rejects(store.remote(privateFile), error => error.status === 503 && !error.message.includes('performance-fixture-secret'));
    mock.method(require('../src/modules/payments/checkout.model.js'), 'findOne', () => ({ select: async () => null }));
    const res = { status(code) { this.code = code; return this; }, json() {}, set() {}, vary() {} };
    await require('../src/modules/tabs/controller.js').download({ params: { id: '1'.repeat(24), asset: 'tab' }, query: { token: 'a'.repeat(64) } }, res, error => { throw error; });
    assert.equal(res.code, 404);
});

test('P09: video seeking streams one range GET without an extra HEAD; missing files and invalid ranges remain distinct', async t => {
    const commands = [];
    mock.method(S3Client.prototype, 'send', async command => {
        commands.push(command); return { ContentLength: 4, ContentRange: 'bytes 0-3/100', Body: require('node:stream').Readable.from(['test']) };
    });
    const app = require('express')(); app.get('/', (req, res, next) => store.video(req, res, privateFile).catch(next));
    const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const result = await fetch(`http://127.0.0.1:${server.address().port}`, { headers: { Range: 'bytes=0-3' } });
    assert.equal(result.status, 206); assert.equal(await result.text(), 'test'); assert.equal(commands.length, 1);
    assert.equal(commands[0].constructor.name, 'GetObjectCommand'); assert.equal(commands[0].input.Range, 'bytes=0-3');
    mock.method(S3Client.prototype, 'send', async () => { throw Object.assign(new Error('missing'), { name: 'NoSuchKey' }); });
    assert.equal(await store.video({}, {}, privateFile), false);
    mock.method(S3Client.prototype, 'send', async () => { throw Object.assign(new Error('range'), { $metadata: { httpStatusCode: 416 } }); });
    await assert.rejects(store.video({}, {}, privateFile), error => error.status === 416);
    mock.method(S3Client.prototype, 'send', async () => { throw Object.assign(new Error('bucket'), { name: 'NoSuchBucket', $metadata: { httpStatusCode: 404 } }); });
    await assert.rejects(store.video({}, {}, privateFile), error => error.status === 503);
});
