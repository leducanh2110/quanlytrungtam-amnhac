const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { mock } = require('node:test');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const User = require('../src/modules/users/model.js');
const Class = require('../src/modules/classes/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
const Assignment = require('../src/modules/assignments/model.js');
const Submission = require('../src/modules/assignments/submission.model.js');
const enrollment = require('../src/modules/enrollments/controller.js');
const submission = require('../src/modules/assignments/submission.controller.js');
const attendance = require('../src/modules/classes/attendance.controller.js');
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

test('legacy subscribe cannot bypass enrollment approval', () => {
    const res = response();
    enrollment.enrollCourse({}, res);
    assert.equal(res.code, 410);
});

test('invalid enrollment type is rejected before querying the database', async () => {
    const res = response();
    await enrollment.requestEnrollment({ user: { id: 'student', role: 'student', studentSince: new Date(0) }, body: { type: 'invalid' } }, res);
    assert.equal(res.code, 400);
});

test('approval refuses a full class and leaves enrollment pending', async () => {
    let saved = false;
    const request = { status: 'pending', enrollmentType: 'offline_class', classId: 'class',
        course: 'course', student: 'student', save: async () => { saved = true; } };
    mock.method(Enrollment, 'findById', async () => request);
    mock.method(Class, 'findById', async () => ({ _id: 'class', course: 'course', status: 'active', students: [] }));
    mock.method(Class, 'updateOne', async () => ({ modifiedCount: 0 }));
    const res = response();
    await enrollment.approveEnrollment({ params: { id: 'enrollment' } }, res);
    assert.equal(res.code, 400);
    assert.equal(saved, false);
    assert.equal(request.status, 'pending');
});

test('teachers cannot view submissions for another teachers class', async () => {
    mock.method(Assignment, 'findById', async () => ({ class: 'class' }));
    mock.method(Class, 'findById', async () => ({ teacher: 'other', students: [] }));
    const res = response();
    await submission.getSubmissionsByAssignment({ params: { assignmentId: 'assignment' }, user: { id: 'teacher', role: 'teacher' } }, res);
    assert.equal(res.code, 403);
});

test('students cannot read class-wide attendance reports', async () => {
    mock.method(Class, 'findById', async () => ({ teacher: 'teacher', students: ['student'] }));
    const req = { params: { classId: 'class' }, user: { id: 'student', role: 'student', studentSince: new Date(0) } };
    for (const handler of [attendance.getAttendanceByClass, attendance.getClassReport]) {
        const res = response();
        await handler(req, res);
        assert.equal(res.code, 403);
    }
});

test('updating a submission for a deleted assignment returns 404', async () => {
    mock.method(Submission, 'findById', async () => ({ student: 'student', assignment: 'deleted', status: 'submitted' }));
    mock.method(Assignment, 'findById', async () => null);
    const res = response();
    await submission.updateSubmission({ params: { id: 'submission' }, user: { id: 'student' }, body: {} }, res);
    assert.equal(res.code, 404);
});

test('a class member can submit an assignment with an ObjectId student reference', async () => {
    mock.method(require('../src/modules/tuition/model.js'), 'find', () => ({ select() { return this; }, lean: async () => [] }));
    const student = new mongoose.Types.ObjectId();
    const assignmentId = new mongoose.Types.ObjectId();
    mock.method(Assignment, 'findById', () => ({ populate: async () => ({
        status: 'active', dueDate: new Date(Date.now() + 86400000), class: { students: [student] },
    }) }));
    mock.method(Submission, 'findOne', async () => null);
    mock.method(Submission.prototype, 'save', async function () { return this; });
    const populated = { populate() { return this; }, then(resolve) { return Promise.resolve({}).then(resolve); } };
    mock.method(Submission, 'findById', () => populated);
    const res = response();
    await submission.submitAssignment({ user: { id: student.toString(), role: 'student', studentSince: new Date(0) },
        body: { assignment: assignmentId.toString(), content: 'My practice' } }, res);
    assert.equal(res.code, 201);
});

test('closed assignments reject submission edits', async () => {
    mock.method(Submission, 'findById', async () => ({ student: 'student', assignment: 'assignment', status: 'submitted' }));
    mock.method(Assignment, 'findById', async () => ({ status: 'closed' }));
    const res = response();
    await submission.updateSubmission({ params: { id: 'submission' }, user: { id: 'student' }, body: {} }, res);
    assert.equal(res.code, 400);
});
