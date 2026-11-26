const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const User = require('../src/modules/users/model.js');
const Class = require('../src/modules/classes/model.js');
const Material = require('../src/modules/materials/model.js');
const id = 'a'.repeat(24), other = 'b'.repeat(24);
const query = value => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, lean() { return this; }, then(a, b) { return Promise.resolve(value).then(a, b); } });
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; }, set() { return this; } });
afterEach(() => mock.restoreAll());

test('F01: a claimed PDF with an executable extension is rejected before writing', async () => {
    const upload = require('../src/modules/materials/upload.js');
    let error, accepted;
    upload.fileFilter({}, { originalname: 'fake.html', mimetype: 'application/pdf' }, (e, ok) => { error = e; accepted = ok; });
    assert.ok(error); assert.notEqual(accepted, true);
});
test('F01: an unknown legacy upload is denied, never passed to express.static', async () => {
    mock.method(Material, 'findOne', () => query(null));
    let passed = false; const res = response();
    await require('../src/modules/materials/legacyAccess.js')({ path: '/unknown.html' }, res, () => { passed = true; });
    assert.equal(passed, false); assert.equal(res.code, 404);
});
test('F04: database failure replacing a material retains the old file', async t => {
    const directory = await fsp.mkdtemp(path.join(os.tmpdir(), 'dat-material-audit-'));
    const file = path.join(directory, 'new.pdf'); await fsp.writeFile(file, '%PDF-1.4\naudit');
    t.after(() => fsp.unlink(file).catch(() => {})); t.after(() => fsp.rmdir(directory).catch(() => {}));
    let oldDeleted = false, attemptedSave = false;
    mock.method(fs, 'existsSync', () => true); mock.method(fs, 'unlinkSync', () => { oldDeleted = true; });
    mock.method(Material, 'findById', () => query({ uploadedBy: id, fileUrl: '/uploads/old.pdf', save: async () => { attemptedSave = true; throw new Error('fixture DB unavailable'); } }));
    mock.method(Material, 'findOneAndUpdate', () => { attemptedSave = true; throw new Error('fixture DB unavailable'); });
    const res = response(); let caught;
    await require('../src/modules/materials/controller.js').replaceFile({ params: { id }, user: { id, role: 'admin' }, file: { path: file, filename: 'new.pdf', mimetype: 'application/pdf', originalname: 'new.pdf', size: 15 } }, res, error => { caught = error; });
    assert.ok(attemptedSave); assert.equal(oldDeleted, false); assert.ok(caught || res.code >= 400);
});
for (const [module, action] of [['authController', 'changePassword'], ['userController', 'changePassword'], ['userController', 'updateUserByAdmin']]) {
    test(`F02: ${module}.${action} revokes old sessions and reset credentials`, async () => {
        const account = { _id: id, role: 'student', studentSince: new Date(0), authVersion: 3, password: 'fixture', resetTokenHash: 'fixture', resetExpiresAt: new Date(), resetSentAt: new Date(), save: async () => {} };
        mock.method(User, 'findById', () => query(account)); mock.method(User, 'findOne', () => query(null));
        mock.method(require('bcryptjs'), 'compare', async () => true);
        const res = response();
        await require(module === 'authController' ? '../src/modules/auth/controller.js' : '../src/modules/users/controller.js')[action]({ user: { id, role: 'admin' }, params: { id }, body: { currentPassword: 'old123', newPassword: 'new123', password: 'new123' } }, res, error => { throw error; });
        assert.equal(res.code, 200); assert.equal(account.authVersion, 4); assert.equal(account.resetTokenHash, undefined);
        mock.method(require('jsonwebtoken'), 'verify', () => ({ id, version: 3 }));
        let passed = false; const denied = response();
        await require('../src/modules/auth/middleware.js').protect({ headers: { authorization: 'Bearer fixture' } }, denied, () => { passed = true; });
        assert.equal(passed, false); assert.equal(denied.code, 401);
    });
}
test('F03: public class and teacher responses exclude roster, internal notes and account contacts', async () => {
    mock.method(Class, 'find', () => query([{ _id: id, name: 'Class', maxStudents: 5, students: [{ _id: other, name: 'Private student' }], note: 'Private note', teacher: { _id: other, name: 'Teacher', email: 'private@example.test' } }]));
    mock.method(User, 'find', () => query([{ _id: other, name: 'Teacher', email: 'private@example.test', phoneNumber: 'private-phone' }]));
    const res = response(); await require('../src/modules/classes/controller.js').getClassesByCourse({ params: { courseId: id } }, res);
    assert.equal(res.data.classes[0].studentCount, 1); assert.equal(res.data.classes[0].remainingSeats, 4);
    assert.equal(res.data.classes[0].students, undefined); assert.equal(res.data.classes[0].note, undefined); assert.equal(res.data.classes[0].teacher.email, undefined);
    const people = response(); await require('../src/modules/users/controller.js').getTeachersPublic({}, people);
    assert.equal(people.data.teachers[0].email, undefined); assert.equal(people.data.teachers[0].phoneNumber, undefined);
});
test('F05: validators preserve plain text/password and attachment URLs', async t => {
    const app = express(); app.use(express.json());
    const { assignmentRules, handleValidation } = require('../src/middlewares/validator.js');
    app.post('/', assignmentRules, handleValidation, (req, res) => res.json(req.body));
    const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const body = { class: id, title: 'A & B / Guitar', password: 'A&b123', dueDate: '2099-01-01', attachmentLinks: ['https://example.test/a.pdf?x=1&y=2'] };
    const res = await fetch(`http://127.0.0.1:${server.address().port}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal(res.status, 200); assert.deepEqual(await res.json(), body);
});
test('F06: only students can be added to class membership', async () => {
    mock.method(User, 'findById', () => query({ _id: other, name: 'Admin', role: 'admin' }));
    mock.method(Class, 'findById', () => query({ students: [], maxStudents: 5, save: async () => {} }));
    const res = response(); await require('../src/modules/classes/controller.js').addStudentToClass({ params: { id }, user: { id, role: 'admin' }, body: { studentId: other } }, res);
    assert.equal(res.code, 400);
});
