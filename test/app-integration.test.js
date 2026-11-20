const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const path = require('path');
const os = require('os');
const User = require('../src/modules/users/model.js');
const Material = require('../src/modules/materials/model.js');
const Course = require('../src/modules/courses/model.js');
const Class = require('../src/modules/classes/model.js');
const q = data => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, then(a, b) { return Promise.resolve(data).then(a, b); } });
const admin = 'a'.repeat(24), teacher = 'b'.repeat(24), course = 'c'.repeat(24);
const original = { ...process.env };
let root, server, state;
beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'dat-app-integration-'));
    process.env.NODE_ENV = 'test'; process.env.TEST_MATERIAL_DIR = root;
    state = { materials: new Map(), fail: false };
    mock.method(require('jsonwebtoken'), 'verify', token => ({ id: token === 'teacher' ? teacher : admin }));
    mock.method(User, 'findById', id => q({ _id: id, name: 'Fixture', role: id === teacher ? 'teacher' : 'admin' }));
    mock.method(Material.prototype, 'save', async function () { if (state.fail) throw new Error('fixture DB failure'); await this.validate(); state.materials.set(String(this._id), this); return this; });
    mock.method(Material, 'findById', id => q(state.materials.get(String(id)) || null));
    mock.method(Material, 'findOne', () => q(null));
    mock.method(Material, 'findOneAndUpdate', (filter, update) => {
        if (state.fail) throw new Error('fixture DB failure');
        const doc = state.materials.get(String(filter._id));
        if (!doc || doc.fileUrl !== filter.fileUrl) return q(null);
        Object.assign(doc, update.$set); return q(doc);
    });
    mock.method(Material, 'findByIdAndDelete', id => { if (state.fail) throw new Error('fixture DB failure'); const doc = state.materials.get(String(id)); state.materials.delete(String(id)); return q(doc); });
    // Importing the real application must neither connect nor start workers.
    mock.method(require('mongoose'), 'connect', () => { throw new Error('Real DB must never be opened'); });
    mock.method(require('../src/modules/payments/service.js'), 'startEmailWorker', () => { throw new Error('Worker must not start'); });
    const app = require('../src/app.js').createApp();
    server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
});
afterEach(async () => {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    for (const filename of await fs.readdir(root)) { assert.equal(path.dirname(path.resolve(root, filename)), root); await fs.unlink(path.join(root, filename)); }
    await fs.rmdir(root); mock.restoreAll(); process.env = { ...original };
});
const request = (url, { method = 'GET', body, role = 'admin', headers = {} } = {}) => fetch(`http://127.0.0.1:${server.address().port}${url}`, { method,
    headers: { ...(role ? { Authorization: `Bearer ${role}` } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}),
});
const form = (title = 'A & B / Guitar', bytes = '%PDF-1.4\nfixture', name = 'fixture.pdf') => { const f = new FormData(); if (title !== null) f.append('title', title); f.append('file', new Blob([bytes], { type: 'application/pdf' }), name); return f; };

test('real app: upload rollback, signature rejection, unknown legacy denial and no worker/DB startup', async () => {
    for (const body of [form(null), form('Title', '<html/>'), form('Title', '%PDF-1.4', 'fake.html')]) {
        assert.equal((await request('/api/materials', { method: 'POST', body })).status, 400);
        assert.deepEqual(await fs.readdir(root), []);
    }
    state.fail = true;
    assert.equal((await request('/api/materials', { method: 'POST', body: form() })).status, 500);
    assert.deepEqual(await fs.readdir(root), []);
    assert.equal((await request('/uploads/unknown.html', { role: null })).status, 404);
    assert.equal((await request('/api/payments', { method: 'POST', body: {} })).status, 410);
});
test('real app: private material view/download/ranges, safe replacement and pre-upload ownership', async () => {
    const created = await request('/api/materials', { method: 'POST', body: form() }); assert.equal(created.status, 201);
    const { material } = await created.json(); assert.equal(material.title, 'A & B / Guitar');
    assert.match(material.fileUrl, /^\/private\/material-files\//);
    assert.equal((await request(material.fileUrl, { role: null })).status, 404);
    const preview = await request(`/api/materials/${material._id}/preview`, { headers: { Range: 'bytes=0-4' } });
    assert.equal(preview.status, 206); assert.equal(await preview.text(), '%PDF-');
    assert.equal((await request(`/api/materials/${material._id}/download`, { role: null })).status, 401);
    assert.equal((await request(`/api/materials/${material._id}/replace-file`, { role: 'teacher', method: 'PUT', body: form() })).status, 403);
    assert.equal((await fs.readdir(root)).length, 1);
    state.fail = true;
    assert.equal((await request(`/api/materials/${material._id}/replace-file`, { method: 'PUT', body: form('Replacement') })).status, 500);
    assert.equal((await fs.readdir(root)).length, 1);
    assert.equal((await request(`/api/materials/${material._id}/delete`, { method: 'DELETE' })).status, 404);
    assert.equal((await request(`/api/materials/${material._id}`, { method: 'DELETE' })).status, 500);
    assert.equal((await fs.readdir(root)).length, 1);
    state.fail = false;
    assert.equal((await request(`/api/materials/${material._id}/replace-file`, { method: 'PUT', body: form('Replacement') })).status, 200);
    assert.equal((await fs.readdir(root)).length, 1);
    assert.equal((await request(`/api/materials/${material._id}`, { method: 'DELETE' })).status, 200);
    assert.deepEqual(await fs.readdir(root), []);
});
test('real app: class update preserves teacher and rejects bad roles/capacity/FKs', async () => {
    const doc = new Class({ _id: course, name: 'Class', course, teacher, students: [admin], maxStudents: 2 });
    mock.method(Class, 'findById', () => q(doc));
    let update;
    mock.method(Class, 'findOneAndUpdate', (filter, data) => { update = data.$set; return q(doc); });
    mock.method(Course, 'exists', async () => false);
    const edit = body => request(`/api/classes/${course}`, { method: 'PUT', body });
    assert.equal((await edit({ name: 'New' })).status, 200); assert.equal(Object.hasOwn(update, 'teacher'), false);
    assert.equal((await edit({ maxStudents: 0 })).status, 400);
    assert.equal((await edit({ course: 'd'.repeat(24) })).status, 400);
    mock.method(User, 'findOne', () => q(null));
    assert.equal((await edit({ teacher: admin })).status, 400);
});
test('real app: competing class additions use an atomic capacity predicate', async () => {
    const cls = { _id: course, students: [], maxStudents: 1 };
    mock.method(User, 'findById', id => q({ _id: id, name: 'Fixture', role: id === admin ? 'admin' : 'student' }));
    mock.method(Class, 'findById', () => q(cls));
    let occupied = false;
    mock.method(Class, 'findOneAndUpdate', (filter, update) => {
        assert.deepEqual(filter.$expr, { $lt: [{ $size: '$students' }, '$maxStudents'] });
        assert.ok(filter.students.$ne); assert.ok(update.$addToSet.students);
        if (occupied) return q(null); occupied = true; return q(cls);
    });
    const responses = await Promise.all(['d'.repeat(24), 'e'.repeat(24)].map(studentId => request(`/api/classes/${course}/add-student`, { method: 'POST', body: { studentId } })));
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
});
