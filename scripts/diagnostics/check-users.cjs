require('../../src/config/env.js');
const mongoose = require('mongoose');
async function run() {
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required; no fallback database is used.');
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        console.log(JSON.stringify(await require('../../src/modules/users/model.js').aggregate([{ $group: { _id: '$role', total: { $sum: 1 } } }]), null, 2));
    } finally { await mongoose.disconnect(); }
}
if (require.main === module) run().catch(() => { console.error('Cannot read user counts. Check configuration.'); process.exitCode = 1; });
module.exports = { run };
