// Read-only: reports duplicates; never deletes scores or changes indexes.
require('../../src/config/env.js');
const mongoose = require('mongoose');
const models = { Submission: require('../../src/modules/assignments/submission.model.js'), Attendance: require('../../src/modules/classes/attendance.model.js') };
async function run() {
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required.');
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        for (const [model, keys] of [['Submission', { assignment: '$assignment', student: '$student' }], ['Attendance', { class: '$class', date: '$date' }]]) {
            const rows = await models[model].aggregate([{ $group: { _id: keys, count: { $sum: 1 } } }, { $match: { count: { $gt: 1 } } }, { $count: 'duplicateGroups' }]);
            console.log(JSON.stringify({ model, duplicateGroups: rows[0]?.duplicateGroups || 0 }));
        }
    } finally { await mongoose.disconnect(); }
}
if (require.main === module) run().catch(() => { console.error('Invariant report failed.'); process.exitCode = 1; });
module.exports = { run };
