const { test } = require('node:test');
const assert = require('node:assert/strict');
// Explicit opt-in. Never falls back to application MONGODB_URI or loads .env.
test('isolated MongoDB: simultaneous seat reservations cannot overbook the last seat', { skip: !process.env.TEST_MONGODB_URI }, async () => {
    const mongoose = require('mongoose');
    const name = `dat_music_test_${require('node:crypto').randomBytes(8).toString('hex')}`;
    const conn = await mongoose.createConnection(process.env.TEST_MONGODB_URI, { dbName: name, serverSelectionTimeoutMS: 5000 }).asPromise();
    const Model = conn.model('Class', require('../src/modules/classes/model.js').schema.clone());
    const ids = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
    let doc;
    try {
        doc = await Model.create({ name: 'Test only', course: new mongoose.Types.ObjectId(), maxStudents: 1, students: [] });
        const result = await Promise.all(ids.map(student => Model.findOneAndUpdate({ _id: doc._id, students: { $ne: student }, $expr: { $lt: [{ $size: '$students' }, '$maxStudents'] } }, { $addToSet: { students: student } }, { new: true })));
        assert.equal(result.filter(Boolean).length, 1); assert.equal((await Model.findById(doc._id)).students.length, 1);
    } finally { if (doc) await Model.deleteOne({ _id: doc._id }); await conn.close(); }
});
