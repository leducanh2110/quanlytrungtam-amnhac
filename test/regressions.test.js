const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { mock } = require('node:test');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const { protect } = require('../src/modules/auth/middleware.js');
const auth = require('../src/modules/auth/controller.js');

afterEach(() => mock.restoreAll());
function response() {
    return { code: 200, status(code) { this.code = code; return this; },
        json(data) { this.data = data; return this; } };
}

test('authentication exposes a string id for ownership comparisons', async () => {
    const id = new mongoose.Types.ObjectId();
    mock.method(jwt, 'verify', () => ({ id }));
    mock.method(User, 'findById', () => ({ select: async () => ({ _id: id, role: 'student', studentSince: new Date(0) }) }));
    const req = { headers: { authorization: 'Bearer test' } };
    let passed = false;
    await protect(req, response(), () => { passed = true; });
    assert.equal(passed, true);
    assert.equal(req.user.id, id.toString());
});

test('public registration cannot create a teacher', async () => {
    mock.method(require('../src/modules/auth/email.js'), 'issue', async () => true);
    mock.method(User, 'findOne', async () => null);
    let savedRole;
    mock.method(User.prototype, 'save', async function () { savedRole = this.role; });
    const res = response();
    await auth.register({ body: { name: 'Student', email: 'a@example.com', password: 'secret123', role: 'teacher' } }, res,
        error => { throw error; });
    assert.equal(res.code, 201);
    assert.equal(savedRole, 'guest');
});
