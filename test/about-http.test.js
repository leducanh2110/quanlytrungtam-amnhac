const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('fs/promises');
const path = require('path');
const User = require('../src/modules/users/model.js');
const Settings = require('../src/modules/about/settings.model.js');
const Photo = require('../src/modules/about/photo.model.js');
const Instructor = require('../src/modules/about/instructor.model.js');
const images = require('../src/modules/about/images.js');
const { errorHandler } = require('../src/middlewares/errorHandler.js');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZxoAAAAASUVORK5CYII=', 'base64');
const unknownId = '0123456789abcdef01234567';
const accounts = [{ _id: 'a'.repeat(24), name: 'An', role: 'teacher' }, { _id: 'b'.repeat(24), name: 'Bình', role: 'teacher' }];
const query = value => ({ select() { return this; }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });
const location = image => path.join(images.directory, path.basename(image));
afterEach(() => mock.restoreAll());

async function serve(t) {
    const state = { settings: null, photos: [], instructors: [], files: new Map(), failCreate: false, failUpdate: false, conflict: false, accounts: accounts.map(item => ({ ...item })) };
    mock.method(fs, 'mkdir', async () => {});
    mock.method(fs, 'writeFile', async (file, bytes) => { assert.equal(path.dirname(file), images.directory); state.files.set(file, Buffer.from(bytes)); });
    mock.method(fs, 'unlink', async file => { if (!state.files.delete(file)) throw Object.assign(new Error('missing'), { code: 'ENOENT' }); });
    mock.method(jwt, 'verify', token => ({ id: token }));
    mock.method(User, 'findById', role => ({ select: async () => ({ _id: role, role, studentSince: new Date(0) }) }));
    mock.method(User, 'findOne', filter => query(state.accounts.find(item => String(item._id) === String(filter._id) && item.role === filter.role) || null));
    mock.method(User, 'find', filter => { assert.equal(filter.role, 'teacher'); return query(state.accounts.filter(item => item.role === 'teacher')); });
    mock.method(Settings, 'findById', async () => state.settings);
    mock.method(Settings, 'findByIdAndUpdate', async (id, update, options) => {
        assert.equal(id, 'main'); assert.equal(options.upsert, true);
        const doc = new Settings({ ...(state.settings?.toObject() || {}), ...update.$set }); await doc.validate(); state.settings = doc; return doc;
    });
    for (const [key, Model] of [['photos', Photo], ['instructors', Instructor]]) {
        const find = id => state[key].find(item => String(item._id) === String(id));
        mock.method(Model, 'find', filter => ({ sort: async sort => {
            assert.deepEqual(sort, { order: 1, createdAt: 1, _id: 1 });
            return state[key].filter(item => filter.isVisible === undefined || item.isVisible === filter.isVisible).slice().sort((a, b) => a.order - b.order || String(a._id).localeCompare(String(b._id)));
        } }));
        mock.method(Model, 'create', async data => {
            if (state.failCreate) throw new Error('Database unavailable');
            const doc = new Model(data); await doc.validate(); state[key].push(doc); return doc;
        });
        mock.method(Model, 'findById', id => query(find(id) || null));
        const update = async (id, data, image) => {
            if (state.failUpdate) throw new Error('Database unavailable');
            const old = find(id); if (!old || (image !== undefined && (state.conflict || image !== old.image))) return null;
            const doc = new Model({ ...old.toObject(), ...data.$set }); await doc.validate(); state[key][state[key].indexOf(old)] = doc; return doc;
        };
        mock.method(Model, 'findByIdAndUpdate', (id, data) => update(id, data));
        mock.method(Model, 'findOneAndUpdate', (filter, data) => update(filter._id, data, filter.image));
        mock.method(Model, 'findByIdAndDelete', async id => { const item = find(id); if (item) state[key].splice(state[key].indexOf(item), 1); return item || null; });
    }
    const app = express(); app.use(express.json());
    app.use('/api/about', require('../src/modules/about/routes.js')); app.use(errorHandler);
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(() => new Promise(resolve => server.close(resolve)));
    const request = (url = '/api/about', { method = 'GET', role = null, body } = {}) => fetch(`http://127.0.0.1:${server.address().port}${url}`, {
        method, headers: { ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(role ? { Authorization: `Bearer ${role}` } : {}) },
        ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }),
    });
    const create = async (type, fields) => {
        const response = await request(`/api/about/admin/${type}`, { role: 'admin', method: 'POST', body: form(fields) });
        assert.equal(response.status, 201); return response.json();
    };
    return { request, state, create };
}

function form(fields, bytes = png, type = 'image/png') {
    const data = new FormData(); for (const [key, value] of Object.entries(fields)) data.append(key, String(value));
    data.append('image', new Blob([bytes], { type }), '../../untrusted.svg'); return data;
}
const teacher = name => ({ teacherId: accounts.find(item => item.name === name)._id, specialty: 'Guitar Acoustic', biography: 'Hướng dẫn từng bước, cùng học viên luyện tập theo mục tiêu.' });

test('public About us supplies usable defaults without inventing photos or instructors', async t => {
    const { request } = await serve(t); const response = await request();
    assert.equal(response.status, 200); const data = await response.json();
    assert.ok(data.settings.headline); assert.ok(data.settings.introduction);
    assert.deepEqual(data.photos, []); assert.deepEqual(data.instructors, []);
    assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('all About us management endpoints require an admin before accepting uploads or writes', async t => {
    const { request, state } = await serve(t);
    for (const [method, suffix] of [['GET', ''], ['PUT', ''], ['POST', '/photos'], ['PUT', '/photos/' + unknownId], ['DELETE', '/photos/' + unknownId], ['POST', '/instructors'], ['PUT', '/instructors/' + unknownId], ['DELETE', '/instructors/' + unknownId]]) {
        for (const role of [null, 'student', 'teacher']) {
            const response = await request('/api/about/admin' + suffix, { role, method, ...(method === 'GET' || method === 'DELETE' ? {} : { body: {} }) });
            assert.equal(response.status, role ? 403 : 401);
        }
    }
    assert.equal(state.files.size, 0); assert.equal(state.settings, null);
});

test('admins can edit introduction and team text while preserving plain text, punctuation and line breaks', async t => {
    const { request } = await serve(t);
    const values = { headline: 'Cùng guitar & âm nhạc', introduction: 'Phòng học / không gian luyện tập.\nLắng nghe & đồng hành.', teamTitle: 'Người đồng hành', teamIntroduction: 'Giới thiệu đội ngũ.', injected: 'discard' };
    const response = await request('/api/about/admin', { method: 'PUT', role: 'admin', body: values });
    assert.equal(response.status, 200); const saved = await response.json(); assert.equal(saved.introduction, values.introduction); assert.equal(saved.injected, undefined);
    const publicPage = await (await request()).json(); assert.deepEqual(publicPage.settings, saved);
});

test('invalid introduction fields are rejected and unknown fields cannot modify settings', async t => {
    const { request, state } = await serve(t);
    for (const body of [{ headline: ' ' }, { teamTitle: [] }, { introduction: 'a'.repeat(6001) }, { teamIntroduction: {} }, { headline: 'a'.repeat(161) }, { unexpected: true }]) {
        assert.equal((await request('/api/about/admin', { method: 'PUT', role: 'admin', body })).status, 400);
    }
    assert.equal(state.settings, null);
});

test('center photos require a real upload, use generated filenames and return a public caption', async t => {
    const { request, state, create } = await serve(t);
    assert.equal((await request('/api/about/admin/photos', { method: 'POST', role: 'admin', body: { caption: 'Phòng học', image: '/uploads/about/forged.png' } })).status, 400);
    const photo = await create('photos', { caption: 'Góc luyện tập', order: 2 });
    assert.match(photo.image, /^\/uploads\/about\/[a-f0-9-]{36}\.png$/); assert.equal(state.files.size, 1); assert.deepEqual(state.files.get(location(photo.image)), png);
    const data = await (await request()).json(); assert.deepEqual(Object.keys(data.photos[0]).sort(), ['_id', 'caption', 'image']);
    assert.equal(data.photos[0].caption, 'Góc luyện tập');
});

test('instructor profiles retain individual portraits and bios without exposing management fields', async t => {
    const { request, create, state } = await serve(t);
    const first = await create('instructors', { ...teacher('An'), order: 1 });
    const second = await create('instructors', { ...teacher('Bình'), order: 0, isVisible: false });
    assert.notEqual(first.image, second.image); assert.equal(state.files.size, 2);
    const page = await (await request()).json(); assert.deepEqual(page.instructors.map(item => item.name), ['An']);
    assert.deepEqual(Object.keys(page.instructors[0]).sort(), ['_id', 'biography', 'image', 'name', 'specialty']);
    const admin = await (await request('/api/about/admin', { role: 'admin' })).json(); assert.equal(admin.instructors.length, 2); assert.equal(admin.instructors[0].name, 'Bình');
});

test('visibility and order changes affect public photos and instructors immediately', async t => {
    const { request, create } = await serve(t);
    for (const type of ['photos', 'instructors']) {
        const first = await create(type, type === 'photos' ? { caption: 'Ảnh A', order: 10 } : { ...teacher('An'), order: 10 });
        const second = await create(type, type === 'photos' ? { caption: 'Ảnh B', order: 20 } : { ...teacher('Bình'), order: 20 });
        const update = data => request(`/api/about/admin/${type}/${second._id}`, { role: 'admin', method: 'PUT', body: data });
        assert.equal((await update({ order: 0 })).status, 200);
        assert.equal((await (await request()).json())[type][0]._id, second._id);
        assert.equal((await update({ isVisible: false })).status, 200);
        assert.deepEqual((await (await request()).json())[type].map(item => item._id), [first._id]);
        assert.equal((await update({ isVisible: true })).status, 200);
        assert.equal((await (await request()).json())[type].length, 2);
    }
});

test('metadata edits preserve images and replacing portraits or photos removes only the old owned file', async t => {
    const { request, create, state } = await serve(t);
    for (const type of ['photos', 'instructors']) {
        const item = await create(type, type === 'photos' ? { caption: 'Phòng đàn' } : teacher('An'));
        const url = `/api/about/admin/${type}/${item._id}`;
        const edited = await request(url, { role: 'admin', method: 'PUT', body: { ...(type === 'photos' ? { caption: 'Phòng luyện tập' } : { biography: 'Giới thiệu mới.' }), image: '/uploads/about/forged.png' } });
        assert.equal((await edited.json()).image, item.image); assert.ok(state.files.has(location(item.image)));
        const replaced = await request(url, { role: 'admin', method: 'PUT', body: form({}) });
        assert.equal(replaced.status, 200); const next = await replaced.json(); assert.notEqual(next.image, item.image);
        assert.equal(state.files.has(location(item.image)), false); assert.ok(state.files.has(location(next.image)));
    }
});

test('invalid files, excessive size and invalid metadata are rejected without storing files', async t => {
    const { request, state } = await serve(t);
    for (const body of [form({ caption: 'Ảnh' }, Buffer.from('<svg/>'), 'image/svg+xml'), form({ caption: 'Ảnh' }, Buffer.from('fake'), 'image/png'), form({ caption: '', order: -1 }), form({ caption: 'Ảnh', isVisible: 'invalid' })]) {
        assert.equal((await request('/api/about/admin/photos', { role: 'admin', method: 'POST', body })).status, 400);
    }
    const result = await request('/api/about/admin/photos', { role: 'admin', method: 'POST', body: form({ caption: 'Ảnh' }, Buffer.alloc(images.maxSize + 1)) });
    assert.equal(result.status, 400); assert.match((await result.json()).message, /5 MB/);
    assert.equal((await request('/api/about/admin/instructors', { role: 'admin', method: 'POST', body: form({ name: 'An', biography: '' }) })).status, 400);
    assert.equal(state.files.size, 0);
});

test('failed creation, replacement and concurrent-image conflicts roll back new uploads', async t => {
    const { request, create, state } = await serve(t);
    state.failCreate = true;
    assert.equal((await request('/api/about/admin/photos', { role: 'admin', method: 'POST', body: form({ caption: 'Ảnh' }) })).status, 500);
    assert.equal(state.files.size, 0); state.failCreate = false;
    const item = await create('instructors', teacher('An')); const url = `/api/about/admin/instructors/${item._id}`;
    state.failUpdate = true; assert.equal((await request(url, { role: 'admin', method: 'PUT', body: form({}) })).status, 500);
    state.failUpdate = false; state.conflict = true; assert.equal((await request(url, { role: 'admin', method: 'PUT', body: form({}) })).status, 409);
    assert.equal(state.files.size, 1); assert.ok(state.files.has(location(item.image)));
});

test('deleting an About us item removes its file and missing or malformed ids return usable errors', async t => {
    const { request, create, state } = await serve(t);
    for (const type of ['photos', 'instructors']) {
        const item = await create(type, type === 'photos' ? { caption: 'Ảnh' } : teacher('An'));
        const url = `/api/about/admin/${type}/${item._id}`;
        assert.equal((await request(url, { role: 'admin', method: 'DELETE' })).status, 200);
        assert.equal(state.files.has(location(item.image)), false);
        assert.equal((await request(url, { role: 'admin', method: 'DELETE' })).status, 404);
        assert.equal((await request(`/api/about/admin/${type}/bad`, { role: 'admin', method: 'PUT', body: form({}) })).status, 400);
        assert.equal((await request(`/api/about/admin/${type}/${unknownId}`, { role: 'admin', method: 'PUT', body: form({}) })).status, 404);
    }
    assert.equal(state.files.size, 0);
});

test('About us image cleanup cannot remove course images or paths outside its own directory', async t => {
    await serve(t);
    const unlink = fs.unlink;
    for (const url of ['/uploads/about/../../secret.png', '/uploads/course-images/01234567-89ab-cdef-0123-456789abcdef.png', '/uploads/avatars/01234567-89ab-cdef-0123-456789abcdef.png']) await images.remove(url);
    assert.equal(unlink.mock.callCount(), 0);
});

test('About us requires an existing teacher account and stores its canonical name before saving an image', async t => {
    const { request, state, create } = await serve(t);
    state.accounts.push({ _id: 'c'.repeat(24), name: 'Student', role: 'student' });
    for (const fields of [{ name: 'Free text' }, { teacherId: 'bad' }, { teacherId: unknownId }, { teacherId: 'c'.repeat(24) }, { teacherId: '' }]) {
        const response = await request('/api/about/admin/instructors', { method: 'POST', role: 'admin', body: form({ ...fields, biography: 'Bio' }) });
        assert.equal(response.status, 400); assert.equal(state.files.size, 0);
    }
    const profile = await create('instructors', { ...teacher('An'), name: 'Forged name' });
    assert.equal(profile.name, 'An'); assert.equal(profile.teacherId, accounts[0]._id);
    const response = await request(`/api/about/admin/instructors/${profile._id}`, { method: 'PUT', role: 'admin', body: { name: 'Forged' } });
    assert.equal(response.status, 400); assert.equal(state.instructors[0].name, 'An');
});

test('teacher renames appear on About us, removed/non-teacher accounts are flagged and can be reassigned without losing the portrait', async t => {
    const { request, state, create } = await serve(t);
    const profile = await create('instructors', teacher('An'));
    state.accounts[0].name = 'An Nguyễn';
    assert.equal((await (await request()).json()).instructors[0].name, 'An Nguyễn');
    state.accounts[0].role = 'student';
    assert.deepEqual((await (await request()).json()).instructors, []);
    const admin = await (await request('/api/about/admin', { role: 'admin' })).json();
    assert.equal(admin.instructors[0].teacherNeedsSelection, true); assert.equal(admin.instructors[0].image, profile.image);
    const response = await request(`/api/about/admin/instructors/${profile._id}`, { method: 'PUT', role: 'admin', body: { teacherId: accounts[1]._id } });
    assert.equal(response.status, 200); const saved = await response.json();
    assert.equal(saved.name, 'Bình'); assert.equal(saved.teacherId, accounts[1]._id); assert.equal(saved.image, profile.image); assert.equal(saved.biography, profile.biography);
});
