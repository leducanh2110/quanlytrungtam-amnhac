const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const User = require('../src/modules/users/model.js');
const Course = require('../src/modules/courses/model.js');
const Instructor = require('../src/modules/about/instructor.model.js');
const Settings = require('../src/modules/about/settings.model.js');
const Photo = require('../src/modules/about/photo.model.js');
const controller = require('../src/modules/courses/controller.js');
const teacherId = 'a'.repeat(24), otherId = 'b'.repeat(24), courseId = 'c'.repeat(24);
const profileId = 'd'.repeat(24);
const query = value => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, then(a, b) { return Promise.resolve(value).then(a, b); } });
let accounts, profiles, course;
beforeEach(() => {
    accounts = [{ _id: teacherId, name: 'Teacher An', role: 'teacher', email: 'private@example.test' }, { _id: otherId, name: 'Teacher Binh', role: 'teacher' }];
    profiles = [{ _id: profileId, teacherId, name: 'Stale name', specialty: 'Fingerstyle', biography: 'Teacher biography from About us.', image: '/uploads/about/01234567-89ab-cdef-0123-456789abcdef.jpg', isVisible: true, order: 1,
        email: 'private@example.test', phoneNumber: 'private-phone', note: 'Internal only' },
    { _id: 'e'.repeat(24), teacherId: otherId, name: 'Teacher Binh', biography: 'Another teacher biography.', isVisible: true, order: 0 }];
    course = { _id: courseId, slug: 'guitar-course', title: 'Guitar', teacherId, teacherName: 'Stale course name', price: 100000 };
    mock.method(User, 'find', filter => { assert.equal(filter.role, 'teacher'); return query(accounts.filter(user => user.role === 'teacher')); });
    mock.method(Course, 'findById', id => query(id === courseId ? course : null));
    mock.method(Course, 'findOne', filter => query(filter.slug === course.slug ? course : null));
    mock.method(Instructor, 'find', filter => {
        assert.equal(filter.isVisible, true, 'Hidden About profiles must not be queried for a public course');
        const rows = profiles.filter(profile => profile.isVisible && (!filter.$or || filter.$or.some(condition => condition.teacherId === null ? !profile.teacherId : String(profile.teacherId) === String(condition.teacherId))));
        return query(rows.slice().sort((a, b) => a.order - b.order || String(a._id).localeCompare(String(b._id))));
    });
    mock.method(Settings, 'findById', async () => null); mock.method(Photo, 'find', () => query([]));
});
afterEach(() => mock.restoreAll());
const detail = async (id = courseId) => {
    const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
    await controller.getCourseById({ params: { id } }, res, error => { throw error; }); return res;
};

test('public course details by slug and ID reuse the same public About profile without account contacts', async t => {
    const app = express(); app.use('/api/courses', require('../src/modules/courses/routes.js')); app.use('/api/about', require('../src/modules/about/routes.js'));
    const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
    const get = path => fetch(`http://127.0.0.1:${server.address().port}${path}`);
    const about = await (await get('/api/about')).json(), expected = about.instructors.find(item => item._id === profileId);
    for (const id of [courseId, course.slug]) {
        const res = await get(`/api/courses/${id}`); assert.equal(res.status, 200); const body = await res.json();
        assert.deepEqual(body.instructorProfile, expected); assert.equal(body.instructorProfile.name, accounts[0].name);
        assert.doesNotMatch(JSON.stringify(body.instructorProfile), /private@example|private-phone|Internal only|teacherNeedsSelection|isVisible/);
    }
});

test('two teachers with the same name are matched by account ID, never by the other teacher biography', async () => {
    accounts[1].name = accounts[0].name;
    const res = await detail(); assert.equal(res.data.instructorProfile._id, profileId);
    assert.equal(res.data.instructorProfile.biography, profiles[0].biography); assert.notEqual(res.data.instructorProfile.biography, profiles[1].biography);
});

test('About edits, profile visibility and account renames appear on the next course read without copying data into Course', async () => {
    assert.equal((await detail()).data.instructorProfile.biography, profiles[0].biography);
    profiles[0].biography = 'Updated About biography'; profiles[0].specialty = 'Acoustic'; accounts[0].name = 'Renamed teacher';
    const updated = (await detail()).data;
    assert.equal(updated.instructorProfile.biography, 'Updated About biography'); assert.equal(updated.instructorProfile.specialty, 'Acoustic');
    assert.equal(updated.instructorProfile.name, 'Renamed teacher'); assert.equal(course.teacherName, 'Stale course name');
    assert.equal(course.instructorProfile, undefined);
    profiles[0].isVisible = false; assert.equal((await detail()).data.instructorProfile, null);
});

test('a missing profile never falls back to an unrelated teacher', async () => {
    profiles = profiles.filter(profile => profile.teacherId !== teacherId);
    const res = await detail(); assert.equal(res.data.instructorProfile, null); assert.equal(res.data.teacherName, accounts[0].name);
});

test('unassigned, removed or demoted course teachers never expose a profile or guess another account with the same name', async () => {
    const find = mock.method(Instructor, 'find', () => assert.fail('No profile lookup without a resolved teacher'));
    accounts[0].role = 'student'; accounts[1].name = accounts[0].name;
    let res = await detail(); assert.equal(res.data.teacherId, null); assert.equal(res.data.instructorProfile, null);
    course.teacherId = null; course.teacherName = ''; res = await detail(); assert.equal(res.data.instructorProfile, null);
    assert.equal(find.mock.callCount(), 0);
});

test('legacy About profiles match only a unique exact resolved teacher name and respect display order', async () => {
    profiles[0].teacherId = null; profiles[0].name = ' teacher an ';
    assert.equal((await detail()).data.instructorProfile._id, profileId);
    accounts[1].name = accounts[0].name; assert.equal((await detail()).data.instructorProfile, null);
    profiles[0].teacherId = teacherId;
    profiles.push({ ...profiles[0], _id: 'f'.repeat(24), biography: 'Later duplicate profile', order: 2 });
    assert.equal((await detail()).data.instructorProfile._id, profileId);
});
