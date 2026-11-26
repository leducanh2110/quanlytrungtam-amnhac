const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const User = require('../src/modules/users/model.js');
const directory = require('../src/modules/users/teacher-directory.js');
const id = 'a'.repeat(24), other = 'b'.repeat(24);
afterEach(() => mock.restoreAll());
const directoryWith = accounts => mock.method(User, 'find', filter => {
    assert.equal(filter.role, 'teacher');
    if (filter._id) assert.ok(filter._id.$in.every(value => /^[a-f0-9]{24}$/.test(value)));
    return { select: fields => { assert.equal(fields, '_id name'); return Promise.resolve(accounts); } };
});

test('course names follow the referenced teacher even when the stored snapshot is stale or forged', async () => {
    directoryWith([{ _id: id, name: 'An Nguyễn' }]);
    const rows = await directory.resolve([{ title: 'Guitar', teacherId: id, teacherName: 'Old / forged' }], 'teacherName');
    assert.equal(rows[0].teacherId, id); assert.equal(rows[0].teacherName, 'An Nguyễn'); assert.equal(rows[0].teacherNeedsSelection, false);
});

test('a removed teacher never gets replaced by a different account with the same name', async () => {
    directoryWith([{ _id: other, name: 'An' }]);
    const [row] = await directory.resolve([{ teacherId: id, teacherName: 'An' }], 'teacherName');
    assert.equal(row.teacherId, null); assert.equal(row.teacherName, ''); assert.equal(row.teacherNeedsSelection, true);
});

test('legacy names link only to a unique exact normalized name and never guess between duplicate names', async () => {
    directoryWith([{ _id: id, name: 'An Nguyễn' }, { _id: other, name: 'Bình' }, { _id: 'c'.repeat(24), name: 'Bình' }]);
    const rows = await directory.resolve([{ name: ' an nguyễn ' }, { name: 'Bình' }, { name: 'Unknown' }], 'name', true);
    assert.equal(rows[0].teacherId, id); assert.equal(rows[0].name, 'An Nguyễn');
    for (const row of rows.slice(1)) { assert.equal(row.teacherId, null); assert.equal(row.teacherNeedsSelection, true); }
    assert.equal(rows[1].name, 'Bình'); assert.equal(rows[2].name, 'Unknown');
});
