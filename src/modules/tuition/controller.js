const mongoose = require('mongoose');
const MonthlyFee = require('./model.js');
const Checkout = require('../payments/checkout.model.js');
const monthly = require('./service.js');
const payments = require('../payments/service.js');
const endpoint = require('../../shared/utils/endpoint.js');
const objectId = value => new mongoose.Types.ObjectId(value);
const summaryFields = {
    count: { $sum: 1 }, amount: { $sum: '$amount' },
    paidCount: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
    paidAmount: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$amount', 0] } },
    unpaidCount: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
    unpaidAmount: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, '$amount', 0] } },
};
const emptySummary = { count: 0, amount: 0, paidCount: 0, paidAmount: 0, unpaidCount: 0, unpaidAmount: 0, overdueCount: 0 };
const serialize = (fee, now) => {
    const value = fee.toObject ? fee.toObject() : fee;
    return { ...value, effectiveStatus: value.status === 'paid' ? 'paid' : value.dueDate < now ? 'overdue' : 'pending' };
};

exports.create = endpoint(async (req, res) => {
    const result = await monthly.create(req.body, req.user.id);
    res.status(201).json(result);
});
exports.list = endpoint(async (req, res) => {
    const now = new Date(), admin = req.user.role === 'admin';
    const base = admin ? {} : { student: objectId(req.user.id) };
    if (req.query.period) base.period = req.query.period;
    if (req.query.classId) base.class = objectId(req.query.classId);
    if (req.query.enrollmentId) base.enrollment = objectId(req.query.enrollmentId);
    if (req.query.search) {
        const pattern = req.query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        base.$or = ['title', 'studentName', 'studentEmail', 'courseTitle', 'className'].map(field => ({ [field]: { $regex: pattern, $options: 'i' } }));
    }
    // Heal a crash after recording the bank transaction but before applying the fee.
    if (!admin) {
        const pending = await MonthlyFee.find({ student: req.user.id, status: 'pending' }).select('_id');
        if (pending.length) {
            const paid = await Checkout.find({ kind: 'tuition', student: req.user.id, status: 'paid', tuition: { $in: pending.map(fee => fee._id) } });
            for (const order of paid) await monthly.fulfill(order);
        }
    }
    const filter = { ...base };
    if (req.query.status === 'paid') filter.status = 'paid';
    if (req.query.status === 'pending') { filter.status = 'pending'; filter.dueDate = { $gte: now }; }
    if (req.query.status === 'overdue') { filter.status = 'pending'; filter.dueDate = { $lt: now }; }
    const page = Number(req.query.page || 1), limit = Number(req.query.limit || 20);
    const fields = { ...summaryFields, overdueCount: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'pending'] }, { $lt: ['$dueDate', now] }] }, 1, 0] } } };
    const [total, fees, reports] = await Promise.all([
        MonthlyFee.countDocuments(filter),
        MonthlyFee.find(filter).populate('student', 'name email phoneNumber').populate('class', 'name')
            .populate('course', 'title').sort({ dueDate: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
        MonthlyFee.aggregate([{ $match: base }, { $facet: {
            summary: [{ $group: { _id: null, ...fields } }],
            ...(admin ? { byClass: [{ $group: { _id: { $ifNull: ['$class', '$enrollment'] }, classId: { $first: '$class' },
                className: { $first: '$className' }, courseTitle: { $first: '$courseTitle' }, ...fields } }, { $sort: { className: 1 } }] } : {}),
        } }]),
    ]);
    res.set('Cache-Control', 'no-store');
    res.json({ fees: fees.map(fee => serialize(fee, now)), total, page, totalPages: Math.ceil(total / limit),
        summary: reports[0]?.summary[0] || emptySummary, byClass: admin ? reports[0]?.byClass || [] : [], asOf: now.toISOString() });
});
const owned = req => MonthlyFee.findOne({ _id: req.params.id, student: req.user.id });
exports.one = endpoint(async (req, res) => {
    const fee = await owned(req);
    if (!fee) return res.status(404).json({ message: 'Không tìm thấy học phí của bạn.' });
    res.set('Cache-Control', 'no-store'); res.json(serialize(fee, new Date()));
});
exports.checkout = endpoint(async (req, res) => {
    const fee = await owned(req);
    if (!fee) return res.status(404).json({ message: 'Không tìm thấy học phí của bạn.' });
    let order = await Checkout.findOne({ kind: 'tuition', tuition: fee._id });
    order = await require('../payments/expiry.js').expire(order);
    if (order?.status === 'cancelled') order = null;
    if (!order) {
        if (fee.status === 'paid') return res.status(409).json({ message: 'Học phí đã được ghi nhận. Không tạo QR để tránh nộp lại.' });
        const config = payments.paymentConfig();
        try {
            order = await Checkout.create({ kind: 'tuition', tuition: fee._id, student: req.user.id,
                amount: fee.amount, originalAmount: fee.amount, reference: payments.code(), ...config });
        } catch (error) {
            if (error.code !== 11000) throw error;
            order = await Checkout.findOne({ kind: 'tuition', tuition: fee._id });
            if (!order) throw error;
        }
    }
    await MonthlyFee.updateOne({ _id: fee._id }, { $set: { checkout: order._id } });
    if (order.status === 'paid') await monthly.fulfill(order);
    res.set('Cache-Control', 'no-store'); res.json(payments.serializeCheckout(order));
});
exports.getCheckout = endpoint(async (req, res) => {
    const fee = await owned(req);
    if (!fee) return res.status(404).json({ message: 'Không tìm thấy học phí của bạn.' });
    let order = await Checkout.findOne({ kind: 'tuition', student: req.user.id, $or: [{ tuition: fee._id }, { cancelledTuition: fee._id }] }).sort({ createdAt: -1, _id: -1 });
    order = await require('../payments/expiry.js').expire(order);
    if (!order) return res.status(404).json({ message: 'Chưa tạo mã QR cho khoản học phí này.' });
    if (order.status === 'paid') await monthly.fulfill(order);
    res.set('Cache-Control', 'no-store'); res.json(payments.serializeCheckout(order));
});
