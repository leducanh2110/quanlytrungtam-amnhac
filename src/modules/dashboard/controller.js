const User = require('../users/model.js');
const Enrollment = require('../enrollments/model.js');
const Class = require('../classes/model.js');
const Course = require('../courses/model.js');
const Checkout = require('../payments/checkout.model.js');
const endpoint = require('../../shared/utils/endpoint.js');

const timeZone = 'Asia/Ho_Chi_Minh';
const currentYear = () => Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(new Date()));
const yearRange = year => ({
    start: new Date(Date.UTC(year, 0, 1) - 7 * 60 * 60 * 1000),
    end: new Date(Date.UTC(year + 1, 0, 1) - 7 * 60 * 60 * 1000),
});

exports.get = endpoint(async (req, res) => {
    const year = req.query.year === undefined ? currentYear() : Number(req.query.year);
    const { start, end } = yearRange(year);
    const learner = { $and: [{ $eq: ['$role', 'student'] }, { $or: [
        { $gt: [{ $size: '$enrolled' }, 0] }, { $gt: [{ $size: '$member' }, 0] },
    ] }] };
    const [people, classes, courses, payments] = await Promise.all([
        User.aggregate([
            { $match: { role: { $in: ['student', 'teacher'] } } },
            { $project: { role: 1 } },
            { $lookup: { from: Enrollment.collection.name, let: { owner: '$_id' }, pipeline: [
                { $match: { $expr: { $and: [{ $eq: ['$student', '$$owner'] }, { $in: ['$status', ['pending', 'confirmed']] }] } } },
                { $limit: 1 },
            ], as: 'enrolled' } },
            { $lookup: { from: Class.collection.name, let: { owner: '$_id' }, pipeline: [
                { $match: { $expr: { $in: ['$$owner', { $ifNull: ['$students', []] }] } } }, { $limit: 1 },
            ], as: 'member' } },
            // Group each user once, regardless of their number of enrollments/classes.
            { $group: { _id: null, students: { $sum: { $cond: [learner, 1, 0] } },
                teachers: { $sum: { $cond: [{ $eq: ['$role', 'teacher'] }, 1, 0] } } } },
        ]),
        Class.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
        Course.countDocuments({}),
        Checkout.aggregate([
            { $match: { status: 'paid', ready: { $ne: false } } },
            // Sum the order amount after discounts once, including multi-course carts.
            { $facet: {
                totals: [{ $group: { _id: null, revenue: { $sum: '$amount' }, orders: { $sum: 1 } } }],
                months: [{ $match: { paidAt: { $gte: start, $lt: end } } },
                    { $group: { _id: { $month: { date: '$paidAt', timezone: timeZone } },
                        courses: { $sum: { $cond: [{ $eq: ['$kind', 'digital'] }, 0, { $subtract: ['$amount', { $ifNull: ['$digitalAmount', 0] }] }] } },
                        digital: { $sum: { $cond: [{ $eq: ['$kind', 'digital'] }, '$amount', { $ifNull: ['$digitalAmount', 0] }] } }, orders: { $sum: 1 } } }],
                years: [{ $match: { paidAt: { $type: 'date' } } },
                    { $group: { _id: { $year: { date: '$paidAt', timezone: timeZone } } } }],
                undated: [{ $match: { paidAt: { $not: { $type: 'date' } } } },
                    { $group: { _id: null, amount: { $sum: '$amount' }, orders: { $sum: 1 } } }],
            } },
        ]),
    ]);
    const paid = payments[0] || {};
    const monthly = new Map((paid.months || []).map(item => [item._id, item]));
    const months = Array.from({ length: 12 }, (_, index) => {
        const month = index + 1, row = monthly.get(month);
        const courses = row?.courses || 0, digital = row?.digital || 0;
        return { month, label: `T${month}`, courses, digital, total: courses + digital, orders: row?.orders || 0 };
    });
    const revenue = months.reduce((sum, item) => ({ total: sum.total + item.total,
        courses: sum.courses + item.courses, digital: sum.digital + item.digital, orders: sum.orders + item.orders }),
    { total: 0, courses: 0, digital: 0, orders: 0 });
    const statusLabels = { upcoming: 'Sắp tới', active: 'Đang học', finished: 'Đã kết thúc' };
    const classStatus = Object.entries(statusLabels).map(([key, label]) => ({ key, label,
        value: classes.find(item => item._id === key)?.count || 0 }));
    const other = classes.filter(item => !Object.hasOwn(statusLabels, item._id)).reduce((sum, item) => sum + item.count, 0);
    if (other) classStatus.push({ key: 'other', label: 'Khác', value: other });
    res.set('Cache-Control', 'no-store');
    res.json({ year, timeZone, generatedAt: new Date().toISOString(),
        availableYears: [...new Set([currentYear(), year, ...(paid.years || []).map(item => item._id)
            .filter(value => Number.isInteger(value) && value >= 2000 && value <= 2100)])].sort((a, b) => b - a),
        totals: { students: people[0]?.students || 0, teachers: people[0]?.teachers || 0,
            classes: classes.reduce((sum, item) => sum + item.count, 0), courses,
            revenue: paid.totals?.[0]?.revenue || 0, paidOrders: paid.totals?.[0]?.orders || 0 },
        classStatus, revenue: { ...revenue, months, undated: { amount: paid.undated?.[0]?.amount || 0, orders: paid.undated?.[0]?.orders || 0 } },
    });
});

exports.yearRange = yearRange;
