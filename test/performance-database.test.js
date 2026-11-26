const { test, before, after, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Course = require('../src/modules/courses/model.js');
const Material = require('../src/modules/materials/model.js');
const User = require('../src/modules/users/model.js');
const Class = require('../src/modules/classes/model.js');
const Enrollment = require('../src/modules/enrollments/model.js');
require('../src/modules/tuition/model.js');
const enabled = !!process.env.TEST_MONGODB_URI;
let courses, students, teacher;
const call = async (handler, query = {}, role = 'admin', student) => {
    const res = { code: 200, status(code) { this.code = code; return this; }, set() { return this; }, json(data) { this.data = data; } };
    await handler({ query, user: { role, id: String(student || teacher._id) }, params: {} }, res, error => { throw error; });
    return res.data;
};
before(async () => {
    if (!enabled) return;
    assert.match(process.env.TEST_MONGODB_URI, /^mongodb:\/\/127\.0\.0\.1:\d+\/dat_commerce_test_[a-f0-9]{32}$/);
    // A sibling database on the same disposable mongod prevents parallel
    // financial tests from changing list counts. Never use application .env.
    await mongoose.connect(process.env.TEST_MONGODB_URI + '_performance', { autoIndex: false, autoCreate: false, maxPoolSize: 5, monitorCommands: true });
    for (const model of [Course, Material, User, Class, Enrollment]) await model.createIndexes();
    [teacher, ...students] = await User.insertMany([
        { name: 'Đặng Hà', email: 'teacher@example.test', password: 'fixture-not-for-login', role: 'teacher' },
        ...Array.from({ length: 6 }, (_, i) => ({ name: `Student ${i}`, email: `student-${i}@example.test`, password: 'fixture-not-for-login', role: 'student', studentSince: new Date(0) })),
    ]);
    courses = await Course.insertMany(Array.from({ length: 37 }, (_, i) => ({ title: i === 0 ? 'Guitar đệm hát' : `Piano ${i}`,
        slug: `isolated-perf-course-${i}`, price: i + 1, teacherId: teacher._id, onlineFormats: ['self_paced'] })));
    const material = (title, course, extra = {}) => ({ title, description: 'Read-only list fixture', fileUrl: '/private/material-files/fixture.pdf',
        originalName: 'fixture.pdf', uploadedBy: teacher._id, fileType: 'pdf', category: 'sheet_nhac', course, ...extra });
    await Material.insertMany([
        ...Array.from({ length: 12 }, (_, i) => material(`Hợp âm ${i}`, courses[0]._id)),
        ...Array.from({ length: 12 }, (_, i) => material(`Secret Piano ${i}`, courses[1]._id)),
        material('Tài liệu chung', null), material('Literal .* sample', courses[0]._id, { originalName: 'Nốt.(1).pdf', tags: ['a+b'] }),
        material('Archived fixture', courses[0]._id, { status: 'archived' }),
    ]);
    await Enrollment.create({ student: students[0]._id, course: courses[0]._id, enrollmentType: 'online_self_paced', status: 'confirmed', activatedAt: new Date() });
    await Class.insertMany(Array.from({ length: 17 }, (_, i) => ({ name: `Class ${i}`, course: courses[1]._id, teacher: teacher._id,
        students: [students[1]._id, students[2]._id], schedule: [{ day: 'Monday', time: '18:00', room: 'Room A' }], mode: 'offline', status: 'active', note: 'Private staff note' })));
});
afterEach(() => mock.restoreAll());
after(async () => { if (enabled) await mongoose.disconnect(); });

test('P10: course pages preserve ordering, names and filters while legacy consumers still receive an array', { skip: !enabled }, async t => {
    const handler = require('../src/modules/courses/controller.js').getAllCourses;
    const first = await call(handler, { page: '1', limit: '10', sort: 'price_asc' });
    const second = await call(handler, { page: '2', limit: '10', sort: 'price_asc' });
    assert.equal(first.total, 37); assert.equal(first.totalPages, 4); assert.equal(first.courses.length, 10);
    assert.equal(first.courses[0].price, 1); assert.equal(second.courses[0].price, 11);
    assert.ok(first.courses.every(course => course.teacherName === teacher.name));
    assert.ok(!first.courses.some(course => second.courses.some(other => String(other._id) === String(course._id))));
    const legacy = await call(handler); assert.ok(Array.isArray(legacy)); assert.equal(legacy.length, 37);
    t.diagnostic(`Fixture payload: legacy=${Buffer.byteLength(JSON.stringify(legacy))} bytes; page10=${Buffer.byteLength(JSON.stringify(first))} bytes`);
    const options = await call(handler, { view: 'options' }); assert.equal(options.length, 37); assert.deepEqual(Object.keys(options[0]).sort(), ['_id', 'title']);
    const filtered = await call(handler, { page: '1', limit: '3', minPrice: '30', maxPrice: '35' });
    assert.equal(filtered.total, 6); assert.equal(filtered.courses.length, 3);
});

test('P10: paged material search retains Vietnamese, filenames, tags, course and uploader matches without regex injection', { skip: !enabled }, async () => {
    const handler = require('../src/modules/materials/controller.js').getAllMaterials;
    const legacy = await call(handler); assert.equal(legacy.materials.length, 26);
    for (const [search, total] of [['dem hat', 13], ['ĐỆM HÁT', 13], ['not.(1).pdf', 1], ['a+b', 1], ['.*', 1], ['dang ha', 26]]) {
        const result = await call(handler, { page: '1', limit: '5', search });
        assert.equal(result.total, total, search); assert.ok(result.materials.length <= 5, search);
    }
    const filename = await call(handler, { page: '1', search: 'not.(1).pdf' }); assert.equal(filename.materials[0].originalName, 'Nốt.(1).pdf');
});

test('P10: student pagination and totals are scoped before search; pending learners cannot discover paid documents', { skip: !enabled }, async () => {
    const handler = require('../src/modules/materials/controller.js').getAllMaterials;
    const owned = await call(handler, { page: '1', limit: '5' }, 'student', students[0]._id);
    assert.equal(owned.total, 14); assert.equal(owned.materials.length, 5); assert.equal(owned.totalPages, 3);
    const forbidden = await call(handler, { page: '1', search: 'Secret Piano' }, 'student', students[0]._id);
    assert.equal(forbidden.total, 0); assert.deepEqual(forbidden.materials, []);
    const pending = await call(handler, { page: '1', search: 'dem hat' }, 'student', students[5]._id);
    assert.equal(pending.total, 0);
    const archived = await call(handler, { page: '1', status: 'archived', search: 'Archived' }, 'student', students[0]._id);
    assert.equal(archived.total, 0);
});

test('P10: user pages enrich only current-page students and do not expose passwords', { skip: !enabled }, async () => {
    const find = Enrollment.find; let ids;
    mock.method(Enrollment, 'find', function (filter, ...rest) { ids = filter.student.$in.map(String); return find.call(this, filter, ...rest); });
    const result = await call(require('../src/modules/users/controller.js').getAllUsers, { role: 'student', page: '2', limit: '2' });
    assert.equal(result.total, 6); assert.equal(result.users.length, 2); assert.equal(result.totalPages, 3);
    assert.deepEqual(ids.sort(), result.users.map(user => String(user._id)).sort());
    assert.ok(result.users.every(user => !user.password && ['students', 'guests'].includes(user.group)));
    ids = null;
    const options = await call(require('../src/modules/users/controller.js').getAllUsers, { role: 'student', view: 'options' });
    assert.equal(ids, null); assert.ok(options.users.every(user => !user.learning && !user.password));
});

test('P10: class pages preserve room and roster; the public class list counts students without querying their contacts', { skip: !enabled }, async () => {
    const handler = require('../src/modules/classes/controller.js');
    const page = await call(handler.getAllClasses, { page: '2', limit: '5' });
    assert.equal(page.total, 17); assert.equal(page.classes.length, 5); assert.equal(page.classes[0].schedule[0].room, 'Room A');
    assert.equal(page.classes[0].students[0].email, students[1].email);
    const studentReads = [];
    const monitor = event => { if (event.commandName === 'find' && event.command.find === 'users') studentReads.push(...(event.command.filter._id?.$in || []).map(String)); };
    mongoose.connection.getClient().on('commandStarted', monitor);
    const res = { json(data) { this.data = data; } };
    try { await handler.getClassesByCourse({ params: { courseId: String(courses[1]._id) } }, res, error => { throw error; }); }
    finally { mongoose.connection.getClient().off('commandStarted', monitor); }
    assert.equal(res.data.classes[0].studentCount, 2); assert.equal(res.data.classes[0].remainingSeats, 8);
    assert.ok(!studentReads.includes(String(students[1]._id))); assert.equal(res.data.classes[0].students, undefined);
    assert.equal(res.data.classes[0].note, undefined); assert.equal(res.data.classes[0].teacher.email, undefined);
});

test('P10: out-of-range pagination is rejected before any list query', { skip: !enabled }, async () => {
    for (const query of [{ page: '0' }, { limit: '101' }, { page: '1e4' }, { page: ['1', '2'] }, { limit: '-1' }]) {
        await assert.rejects(call(require('../src/modules/courses/controller.js').getAllCourses, query), error => error.status === 400);
    }
});
