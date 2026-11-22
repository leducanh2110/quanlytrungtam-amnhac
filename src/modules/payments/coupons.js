const Coupon = require('./coupon.model.js');
const fail = message => { const error = new Error(message); error.status = 400; throw error; };

const quote = async (code, userId, courses) => {
    const coupon = await Coupon.findOne({ code: String(code).trim().toUpperCase() });
    if (!coupon || !coupon.isActive) fail('Mã giảm giá không tồn tại hoặc đã tắt.');
    const now = new Date();
    if (coupon.startDate && coupon.startDate > now) fail('Mã giảm giá chưa đến ngày sử dụng.');
    if (coupon.endDate && coupon.endDate < now) fail('Mã giảm giá đã hết hạn.');
    const active = (coupon.reservations || []).filter(entry => entry.expiresAt > now);
    if (coupon.usageLimit != null && coupon.usedCount + active.length >= coupon.usageLimit) fail('Mã giảm giá đã hết lượt sử dụng.');
    if (coupon.usedBy.some(entry => String(entry.user) === String(userId)) || active.some(entry => String(entry.user) === String(userId))) fail('Bạn đã sử dụng hoặc đang có đơn giữ mã giảm giá này.');
    const total = courses.reduce((sum, course) => sum + course.price, 0);
    if (!Number.isSafeInteger(total) || total < 0) fail('Tổng tiền không hợp lệ.');
    if (total < coupon.minOrderAmount) fail(`Đơn hàng tối thiểu ${coupon.minOrderAmount.toLocaleString('vi-VN')}đ để áp dụng mã.`);
    const allowed = new Set(coupon.applicableCourses.map(String));
    const eligible = courses.filter(course => !allowed.size || allowed.has(String(course._id)));
    if (!eligible.length) fail('Mã giảm giá không áp dụng cho khóa học đã chọn.');
    const eligibleAmount = eligible.reduce((sum, course) => sum + course.price, 0);
    let discount = coupon.discountType === 'percentage' ? Math.floor(eligibleAmount * coupon.discountValue / 100) : coupon.discountValue;
    if (coupon.discountType === 'percentage' && coupon.maxDiscount != null) discount = Math.min(discount, coupon.maxDiscount);
    discount = Math.max(0, Math.min(eligibleAmount, discount));
    return { coupon, discount, finalAmount: total - discount, originalAmount: total, eligibleCourseIds: eligible.map(course => String(course._id)) };
};

// A single atomic update enforces both the global limit and one use per buyer.
const reserve = async (coupon, userId, checkoutId) => {
    const now = new Date();
    const reserved = await Coupon.findOneAndUpdate({ _id: coupon._id, isActive: true, updatedAt: coupon.updatedAt,
        'usedBy.user': { $ne: userId },
        reservations: { $not: { $elemMatch: { user: userId, expiresAt: { $gt: now } } } },
        $and: [
            { $or: [{ startDate: null }, { startDate: { $lte: now } }] },
            { $or: [{ endDate: null }, { endDate: { $gte: now } }] },
            { $or: [{ usageLimit: null }, { $expr: { $lt: [{ $add: ['$usedCount', { $size: { $filter: {
                input: { $ifNull: ['$reservations', []] }, as: 'reservation', cond: { $gt: ['$$reservation.expiresAt', now] },
            } } }] }, '$usageLimit'] } }] },
        ],
    }, { $push: { reservations: { user: userId, checkout: checkoutId, expiresAt: new Date(Date.now() + 30 * 60000) } } }, { returnDocument: 'after' });
    if (!reserved && !await Coupon.exists({ _id: coupon._id, $or: [
        { usedBy: { $elemMatch: { user: userId, checkout: checkoutId } } },
        { reservations: { $elemMatch: { user: userId, checkout: checkoutId, expiresAt: { $gt: now } } } },
    ] })) {
        fail('Mã vừa thay đổi hoặc hết lượt sử dụng. Vui lòng áp dụng lại.');
    }
};
// Existing usedBy/usedCount are historical committed data and are never
// reclassified automatically. Only new, unpaid reservations can expire.
const release = (couponId, checkoutId) => Coupon.updateOne({ _id: couponId }, { $pull: { reservations: { checkout: checkoutId } } });
const expire = () => Coupon.updateMany({ 'reservations.expiresAt': { $lte: new Date() } },
    { $pull: { reservations: { expiresAt: { $lte: new Date() } } } });
const commit = async order => {
    if (!order.coupon || order.status !== 'paid') return;
    await Coupon.updateOne({ _id: order.coupon, 'usedBy.checkout': { $ne: order._id } }, {
        $inc: { usedCount: 1 }, $pull: { reservations: { checkout: order._id } },
        $push: { usedBy: { user: order.student, checkout: order._id, usedAt: order.paidAt || new Date(),
            latePayment: !!order.expiresAt && order.expiresAt < (order.paidAt || new Date()) } },
    });
};

module.exports = { quote, reserve, release, expire, commit };
