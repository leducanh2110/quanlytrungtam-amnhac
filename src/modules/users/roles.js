const Checkout = require('../payments/checkout.model.js');

const values = ['guest', 'student', 'teacher', 'admin'];
const isCustomer = role => role === 'guest' || role === 'student';
const isStaff = role => role === 'teacher' || role === 'admin';
// Tabs alone do not enroll their purchaser in a course. An order is evidence
// only after payment confirmation, including a legitimately free course.
const paidFilter = student => ({
    ...(student === undefined ? {} : { student }), status: 'paid', ready: { $ne: false },
    $or: [{ kind: 'course', enrollment: { $ne: null } },
        { kind: 'cart', 'enrollments.0': { $exists: true } }],
});
const learnerIds = ids => Checkout.distinct('student', paidFilter(ids && { $in: ids }));

const resolve = async user => {
    if (isStaff(user.role)) return user.role;
    if (!isCustomer(user.role)) return 'guest';
    if (user.studentSince) return 'student';
    const id = user._id || user.id;
    if (!id) return 'guest';
    return await Checkout.exists(paidFilter(id)) ? 'student' : 'guest';
};
const resolveMany = async users => {
    const candidates = users.filter(user => isCustomer(user.role) && !user.studentSince);
    const ids = new Set(candidates.length ? (await learnerIds(candidates.map(user => user._id))).map(String) : []);
    return users.map(user => ({ ...user, role: isStaff(user.role) ? user.role
        : isCustomer(user.role) && (user.studentSince || ids.has(String(user._id))) ? 'student' : 'guest' }));
};
// Used by the authoritative payment fulfillment path. Replays are idempotent;
// no customer payment can turn an administrator or teacher into a student.
const promote = async (student, paidAt = new Date()) => {
    if (!student) return;
    await require('./model.js').updateOne({ _id: student, role: { $in: ['guest', 'student'] } },
        { $set: { role: 'student' }, $min: { studentSince: paidAt } });
};
const publicUser = async (user, knownRole) => {
    if (!user) return user;
    const data = user.toObject ? user.toObject() : { ...user };
    data.role = knownRole || await resolve(user);
    delete data.studentSince;
    return data;
};
const learnerLookups = owner => [{ $lookup: {
    from: Checkout.collection.name, let: { owner }, pipeline: [
        { $match: { ...paidFilter(), $expr: { $eq: ['$student', '$$owner'] } } }, { $limit: 1 }, { $project: { _id: 1 } },
    ], as: 'paidCourses',
} }];
const learnerExpression = (role = '$role', since = '$studentSince') => ({ $and: [
    { $in: [role, ['guest', 'student']] },
    { $or: [{ $ne: [{ $ifNull: [since, null] }, null] }, { $gt: [{ $size: '$paidCourses' }, 0] }] },
] });
module.exports = { values, isCustomer, isStaff, learnerIds, resolve, resolveMany, promote, publicUser, learnerLookups, learnerExpression };
