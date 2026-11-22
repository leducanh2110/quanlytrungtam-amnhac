const Checkout = require('./checkout.model.js');

// Read-only report. Historical paid duplicates require human review against the
// bank statement; never merge orders, revoke access or adjust revenue here.
const paidDuplicates = () => Checkout.aggregate([
    { $match: { status: 'paid', ready: { $ne: false }, kind: { $in: ['course', 'cart'] } } },
    { $project: { reference: 1, amount: 1, paidAt: 1, enrollmentIds: {
        $cond: [{ $eq: ['$kind', 'cart'] }, '$enrollments', ['$enrollment']],
    } } },
    { $unwind: '$enrollmentIds' },
    { $match: { enrollmentIds: { $type: 'objectId' } } },
    { $group: { _id: '$enrollmentIds', checkouts: { $addToSet: { _id: '$_id', reference: '$reference', amount: '$amount', paidAt: '$paidAt' } } } },
    { $match: { 'checkouts.1': { $exists: true } } },
    { $sort: { _id: 1 } }, { $limit: 50 },
    { $lookup: { from: 'enrollments', localField: '_id', foreignField: '_id', as: 'enrollment' } },
    { $lookup: { from: 'courses', localField: 'enrollment.course', foreignField: '_id', as: 'course' } },
    { $project: { _id: 1, checkouts: 1, courseTitle: { $ifNull: [{ $arrayElemAt: ['$course.title', 0] }, 'Khóa học đã ngừng cung cấp'] } } },
]);
module.exports = { paidDuplicates };
