require('../../src/config/env.js');
const mongoose = require('mongoose');
const User = require('../../src/modules/users/model.js');
async function run() {
    const { MONGODB_URI, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = process.env;
    if (!MONGODB_URI || !SEED_ADMIN_EMAIL || !SEED_ADMIN_PASSWORD) throw new Error('Set MONGODB_URI, SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD.');
    require('../../src/modules/auth/passwords.js').validate(SEED_ADMIN_PASSWORD);
    try {
        await mongoose.connect(MONGODB_URI);
        const existing = await User.exists({ email: SEED_ADMIN_EMAIL.trim().toLowerCase() });
        if (existing) { console.log('Account already exists; no account data changed.'); return; }
        await User.create({ name: process.env.SEED_ADMIN_NAME || 'Admin', email: SEED_ADMIN_EMAIL.trim().toLowerCase(), password: SEED_ADMIN_PASSWORD, role: 'admin' });
        console.log('Admin created.');
    } finally { await mongoose.disconnect(); }
}
if (require.main === module) run().catch(() => { console.error('Admin bootstrap failed; check configuration names and password policy.'); process.exitCode = 1; });
module.exports = { run };
