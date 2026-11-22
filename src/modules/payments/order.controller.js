const Checkout = require('./checkout.model.js');
const endpoint = require('../../shared/utils/endpoint.js');

exports.my = endpoint(async (req, res) => {
    const page = Number(req.query.page || 1), limit = Number(req.query.limit || 20);
    const filter = { student: req.user.id, ready: { $ne: false } };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.from) filter.createdAt = { $gte: new Date(`${req.query.from}T00:00:00+07:00`) };
    if (req.query.to) filter.createdAt = { ...filter.createdAt, $lte: new Date(`${req.query.to}T23:59:59.999+07:00`) };
    const [total, orders] = await Promise.all([
        Checkout.countDocuments(filter),
        Checkout.find(filter).select('+digitalDelivery')
            .populate({ path: 'enrollment', select: 'course enrollmentType', populate: { path: 'course', select: 'title' } })
            .populate('product', 'title').populate('tuition', 'title period').sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    ]);
    res.set('Cache-Control', 'private, no-store');
    res.json({ total, page, limit, totalPages: Math.ceil(total / limit), orders: orders.map(order => ({
        _id: order._id, reference: order.reference, kind: order.kind || 'course',
        amount: order.amount, originalAmount: order.originalAmount ?? order.amount, discountAmount: order.discountAmount || 0,
        couponCode: order.couponCode, status: order.status, createdAt: order.createdAt, paidAt: order.paidAt,
        expiresAt: order.expiresAt, paymentState: order.status === 'paid' ? 'paid' : order.expiresAt && order.expiresAt <= new Date() ? 'expired' : 'pending',
        enrollmentId: order.enrollment?._id || order.enrollments?.[0],
        enrollmentType: order.enrollment?.enrollmentType,
        tuitionId: order.tuition?._id,
        items: (order.kind === 'cart' || order.kind === 'digital') && order.lineItems?.length
            ? order.lineItems.map(item => ({ title: item.title, price: item.price, courseId: item.course, productId: item.product }))
            : [{ courseId: order.enrollment?.course?._id, title: order.kind === 'digital' ? order.digitalDelivery?.title || order.product?.title || 'Tab / bản nhạc đã ngừng bán'
                : order.kind === 'tuition' ? `${order.tuition?.title || 'Học phí tháng'} · ${order.tuition?.period || ''}`
                    : order.enrollment?.course?.title || 'Khóa học đã ngừng cung cấp', price: order.originalAmount ?? order.amount }],
    })) });
});
