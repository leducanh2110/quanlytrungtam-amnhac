// Targeted maintenance: merge one wrongly attributed paid cart into an existing
// activated enrollment of its real buyer. Dry run by default; never sends email.
const fs = require('node:fs/promises');
const path = require('node:path');
const mongoose = require('mongoose');
const id = value => String(value?._id || value || '');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

function makePlan(order, source, target, from, to) {
    assert(from !== to && id(order.student) === from && id(source.student) === from && id(target.student) === to, 'Owner mismatch');
    assert(order.kind === 'cart' && order.status === 'paid' && order.ready !== false, 'Only a finalized paid cart can be repaired');
    assert(order.enrollments?.length === 1 && order.lineItems?.length === 1 && id(order.enrollments[0]) === id(source), 'Unexpected cart structure');
    assert(id(order.lineItems[0].enrollment) === id(source) && id(order.lineItems[0].course) === id(source.course), 'Cart/enrollment mismatch');
    assert(source.enrollmentType === 'online_self_paced' && target.enrollmentType === 'online_self_paced' && !source.classId, 'Only self-paced enrollment ownership can be merged');
    assert(id(source.paymentOrder) === id(order) && source.status === 'confirmed' && id(source.course) === id(target.course), 'Unexpected source registration');
    assert(target.status === 'confirmed' && target.activatedAt, 'Target must already own an activated registration for the same course');
    return { student: target.student, enrollments: [target._id], lineItems: order.lineItems.map(item => ({ ...item, enrollment: target._id })) };
}

async function main() {
    require('../../src/config/env.js');
    const args = process.argv.slice(2);
    const arg = name => args[args.indexOf(name) + 1];
    const reference = arg('--reference'), from = arg('--from'), to = arg('--to');
    assert(args.includes('--reference') && /^GC[A-F0-9]{20}$/.test(reference), 'Specify --reference GC...');
    assert(args.includes('--from') && args.includes('--to') && mongoose.isObjectIdOrHexString(from) && mongoose.isObjectIdOrHexString(to), 'Specify --from and --to user IDs');
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000, autoIndex: false, autoCreate: false });
    const Checkout = require('../../src/modules/payments/checkout.model.js'), Enrollment = require('../../src/modules/enrollments/model.js');
    const User = require('../../src/modules/users/model.js'), Progress = require('../../src/modules/lectures/progress.model.js');
    const order = await Checkout.findOne({ reference }).select('_id student kind status ready enrollments lineItems cartKey').lean();
    assert(order, 'Order not found');
    if (id(order.student) === to) { console.log(JSON.stringify({ alreadyApplied: true, reference })); return; }
    const people = await User.find({ _id: { $in: [from, to] }, role: 'student' }).select('_id').lean();
    assert(people.length === 2, 'Both owners must be existing student accounts');
    assert(order.enrollments?.length === 1, 'Expected one self-paced enrollment');
    const source = await Enrollment.findById(order.enrollments[0]).select('+accessCode').lean();
    assert(source, 'Source registration missing');
    const targets = await Enrollment.find({ student: to, course: source.course, enrollmentType: 'online_self_paced', status: 'confirmed', activatedAt: { $ne: null } }).lean();
    assert(targets.length === 1, 'Expected exactly one existing activated target registration');
    const plan = makePlan(order, source, targets[0], from, to);
    const [otherOrders, progress, fees, consultations] = await Promise.all([
        Checkout.countDocuments({ _id: { $ne: order._id }, $or: [{ enrollment: source._id }, { enrollments: source._id }, { 'lineItems.enrollment': source._id }] }),
        Progress.countDocuments({ enrollment: source._id }),
        require('../../src/modules/tuition/model.js').countDocuments({ enrollment: source._id }),
        require('../../src/modules/enrollments/consultation.model.js').countDocuments({ enrollment: source._id }),
    ]);
    assert(!otherOrders && !progress && !fees && !consultations, 'Source registration has other linked data; manual review required');
    if (!args.includes('--apply')) { console.log(JSON.stringify({ dryRun: true, reference, from, to, mergeInto: id(targets[0]) })); return; }

    const directory = path.resolve(__dirname, '../../private/maintenance');
    await fs.mkdir(directory, { recursive: true });
    const audit = path.join(directory, `owner-${id(order)}-${Date.now()}.json`);
    const backup = { at: new Date().toISOString(), reference, from, to, order, source, targetEnrollment: targets[0]._id, applied: false };
    await fs.writeFile(audit, JSON.stringify(backup, null, 2), { flag: 'wx' });
    let changed = false, removed = false;
    try {
        const update = await Checkout.updateOne({ _id: order._id, student: from, status: 'paid', enrollments: source._id }, { $set: plan, $unset: { cartKey: 1 } });
        assert(update.modifiedCount === 1, 'Order changed concurrently'); changed = true;
        const deletion = await Enrollment.deleteOne({ _id: source._id, student: from, paymentOrder: order._id, enrollmentType: 'online_self_paced', ...(source.updatedAt ? { updatedAt: source.updatedAt } : {}) });
        assert(deletion.deletedCount === 1, 'Registration changed concurrently'); removed = true;
        assert(await Checkout.exists({ _id: order._id, student: to, enrollments: targets[0]._id, status: 'paid' }), 'Verification failed');
        const sourceFlags = await require('../../src/modules/enrollments/access.js').get(from);
        backup.applied = true;
        await fs.writeFile(audit, JSON.stringify(backup, null, 2));
        console.log(JSON.stringify({ applied: true, reference, sourceOrderCount: await Checkout.countDocuments({ student: from }), sourceFlags, targetOrderCount: await Checkout.countDocuments({ student: to }), audit: path.relative(path.resolve(__dirname, '../..'), audit) }));
    } catch (error) {
        if (removed) await Enrollment.collection.insertOne(source);
        if (changed) {
            const original = { student: order.student, enrollments: order.enrollments, lineItems: order.lineItems };
            if (order.cartKey) original.cartKey = order.cartKey;
            await Checkout.updateOne({ _id: order._id, student: to }, { $set: original });
        }
        throw error;
    }
}
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
module.exports = { makePlan };
