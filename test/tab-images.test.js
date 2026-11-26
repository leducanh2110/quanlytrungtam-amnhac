const { test, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const paths = require('../src/config/paths.js');
const TabProduct = require('../src/modules/tabs/model.js');
const User = require('../src/modules/users/model.js');
const { S3Client } = require('@aws-sdk/client-s3');
const originalPaths = { ...paths }, environment = { ...process.env };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const query = value => ({ select() { return this; }, sort() { return this; }, then(a, b) { return Promise.resolve(value).then(a, b); } });
let root, state, failSave, server, base;
before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'dat-tab-images-'));
    paths.root = root;
    paths.uploads = path.join(root, 'uploads'); paths.private = path.join(root, 'private');
});
afterEach(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); server = null; }
    require('../src/shared/storage/objects.js').close(); mock.restoreAll(); process.env = { ...environment };
});
after(async () => {
    Object.assign(paths, originalPaths);
    assert.equal(path.dirname(await fs.realpath(root)), await fs.realpath(os.tmpdir())); assert.ok(path.basename(root).startsWith('dat-tab-images-'));
    await fs.rm(root, { recursive: true, force: true });
});
async function setup(t) {
    Object.assign(process.env, { NODE_ENV: 'test', FILE_STORAGE: 'local', TRUST_PROXY_HOPS: '0' });
    state = new Map(); failSave = false;
    mock.method(require('jsonwebtoken'), 'verify', role => ({ id: role }));
    mock.method(User, 'findById', role => query({ _id: role, role, name: 'Fixture', studentSince: new Date(0) }));
    mock.method(require('../src/modules/materials/model.js'), 'findOne', () => query(null));
    mock.method(TabProduct, 'findById', id => query(state.has(id) ? new TabProduct(state.get(id)) : null));
    mock.method(TabProduct, 'find', () => query([...state.values()].filter(row => row.active)));
    mock.method(TabProduct.prototype, 'save', async function () {
        if (failSave) throw new Error('Fixture database failure');
        state.set(String(this._id), this.toObject()); return this;
    });
    const app = require('../src/app.js').createApp();
    server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    base = `http://127.0.0.1:${server.address().port}`;
    return (url, { body, role = 'admin', method = body ? 'POST' : 'GET' } = {}) => fetch(base + url, {
        method, headers: role ? { Authorization: `Bearer ${role}` } : {}, ...(body ? { body } : {}), redirect: 'manual',
    });
}
function form({ image = png, mime = 'image/png', tab = true } = {}) {
    const data = new FormData();
    for (const [key, value] of Object.entries({ title: 'Tab kiểm thử', description: 'Ảnh giới thiệu riêng', category: 'sheet', price: '1000', demoVideoUrl: 'https://video.example.test/demo', active: 'true' })) data.append(key, value);
    if (tab) data.append('tabFile', new Blob(['%PDF-1.4 fixture'], { type: 'application/pdf' }), 'paid-sheet.pdf');
    if (image) data.append('image', new Blob([image], { type: mime }), 'cover.png');
    return data;
}
const files = async folder => fs.readdir(folder).catch(() => []);

test('tab covers: new products require a cover, and upload is admin-only before storing any file', async t => {
    const request = await setup(t), folder = path.join(paths.private, 'tab-files'), before = await files(folder);
    for (const role of [null, 'student', 'teacher']) {
        const res = await request('/api/tabs/admin/products', { body: form(), role }); assert.equal(res.status, role ? 403 : 401);
    }
    const res = await request('/api/tabs/admin/products', { body: form({ image: null }) });
    assert.equal(res.status, 400); assert.match((await res.json()).message, /ảnh/);
    assert.deepEqual(await files(folder), before); assert.equal(state.size, 0);
});

test('tab covers: a public cover is stored separately from paid documents and returned on the public catalog', async t => {
    const request = await setup(t);
    const res = await request('/api/tabs/admin/products', { body: form() }); assert.equal(res.status, 201);
    const item = await res.json(); assert.match(item.image, /^\/uploads\/tab-images\/[a-f0-9-]{36}\.png$/);
    assert.equal(item.tabFilename, undefined); assert.equal(item.demoVideoUrl, undefined);
    const cover = await request(item.image, { role: null }); assert.equal(cover.status, 200); assert.deepEqual(Buffer.from(await cover.arrayBuffer()), png);
    const list = await request('/api/tabs/products', { role: null }); assert.equal((await list.json())[0].image, item.image);
    const saved = state.get(item._id); assert.equal((await request('/uploads/' + saved.tabFilename, { role: null })).status, 404);
    assert.equal((await fs.readFile(path.join(paths.private, 'tab-files', saved.tabFilename))).toString(), '%PDF-1.4 fixture');
});

test('tab covers: edit preserves cover/document when omitted; replacing a cover retains the original purchased document', async t => {
    const request = await setup(t);
    const item = await (await request('/api/tabs/admin/products', { body: form() })).json();
    const filename = state.get(item._id).tabFilename;
    let res = await request('/api/tabs/admin/products/' + item._id, { method: 'PUT', body: form({ image: null, tab: false }) });
    assert.equal(res.status, 200); assert.equal((await res.json()).image, item.image);
    res = await request('/api/tabs/admin/products/' + item._id, { method: 'PUT', body: form({ tab: false }) });
    assert.equal(res.status, 200); const edited = await res.json(); assert.notEqual(edited.image, item.image);
    assert.equal((await request(item.image, { role: null })).status, 404); assert.equal((await request(edited.image, { role: null })).status, 200);
    assert.equal(state.get(item._id).tabFilename, filename); await fs.access(path.join(paths.private, 'tab-files', filename));
});

test('tab covers: legacy products without images can still be edited without changing their paid document', async t => {
    const request = await setup(t);
    const legacy = new TabProduct({ title: 'Legacy', category: 'tab', price: 1000, tabFilename: 'legacy-paid.pdf', demoVideoUrl: 'https://video.example.test/legacy' });
    state.set(String(legacy._id), legacy.toObject());
    const res = await request('/api/tabs/admin/products/' + legacy._id, { method: 'PUT', body: form({ tab: false, image: null }) });
    assert.equal(res.status, 200); assert.equal((await res.json()).image, '');
    assert.equal(state.get(String(legacy._id)).tabFilename, 'legacy-paid.pdf');
});

test('tab covers: fake/oversized images and save failures leave no newly uploaded files behind', async t => {
    const request = await setup(t), covers = path.join(paths.uploads, 'tab-images'), documents = path.join(paths.private, 'tab-files');
    const previous = { covers: await files(covers), documents: await files(documents) };
    for (const image of [Buffer.from('<script>fake image</script>'), Buffer.alloc(5 * 1024 * 1024 + 1)]) {
        const res = await request('/api/tabs/admin/products', { body: form({ image }) }); assert.equal(res.status, 400);
        assert.deepEqual(await files(covers), previous.covers); assert.deepEqual(await files(documents), previous.documents);
    }
    failSave = true;
    assert.equal((await request('/api/tabs/admin/products', { body: form() })).status, 500);
    assert.deepEqual(await files(covers), previous.covers); assert.deepEqual(await files(documents), previous.documents);
});

test('tab covers: production storage uses private B2 objects and short-lived redirects for public covers', async t => {
    const request = await setup(t);
    Object.assign(process.env, { FILE_STORAGE: 'b2', B2_KEY_ID: 'fixture-key', B2_APPLICATION_KEY: 'fixture-secret',
        B2_BUCKET_NAME: 'fixture-bucket', B2_REGION: 'us-east-005', B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com' });
    const commands = [];
    mock.method(S3Client.prototype, 'send', async command => { commands.push(command); return { ContentLength: png.length }; });
    mock.method(require('@aws-sdk/s3-request-presigner'), 'getSignedUrl', async (_client, _command, options) => { assert.equal(options.expiresIn, 60); return 'https://fixture.invalid/signed-image'; });
    const res = await request('/api/tabs/admin/products', { body: form() }); assert.equal(res.status, 201);
    const item = await res.json(), writes = commands.filter(command => command.constructor.name === 'PutObjectCommand');
    assert.equal(writes.length, 2); assert.ok(writes.some(command => command.input.Key.startsWith('uploads/tab-images/')));
    assert.ok(writes.some(command => command.input.Key.startsWith('private/tab-files/'))); assert.ok(writes.every(command => command.input.ACL === undefined));
    const cover = await request(item.image, { role: null }); assert.equal(cover.status, 307); assert.equal(cover.headers.get('Location'), 'https://fixture.invalid/signed-image');
});
