const { randomUUID } = require('node:crypto');
const Checkout = require('./checkout.model.js');
const Coupon = require('./coupon.model.js');
const claims = require('./claims.js');
const coupons = require('./coupons.js');
const { storeFilter } = require('./order-kinds.js');
const fail = (status, code, message) => Object.assign(new Error(message), { status, code });
const enrollmentIds = order => order.kind === 'cart' ? order.enrollments : [order.enrollment || order.retiredEnrollment];
async function cleanRetired(order) {
    await claims.release(enrollmentIds(order), order._id);
    if (order.coupon) await coupons.release(order.coupon, order._id);
    await Checkout.updateOne({ _id: order._id, preparationAbandonedAt: { $ne: null } }, { $set: { preparationCleanedAt: new Date() } });
}

async function prepare(input) {
    if (input.ready !== false) return require('./expiry.js').expire(input);
    if (input.preparationAbandonedAt) throw fail(409, 'CHECKOUT_RETIRED', 'Đơn chưa tạo QR đã dừng. Vui lòng tạo lại thanh toán.');
    const token = randomUUID(), now = new Date();
    const order = await Checkout.findOneAndUpdate({ _id: input._id, ready: false, status: 'pending', preparationAbandonedAt: null,
        $or: [{ preparationLockUntil: null }, { preparationLockUntil: { $lt: now } }] }, {
        $set: { preparationToken: token, preparationLockUntil: new Date(Date.now() + 120000) }, $inc: { preparationAttempts: 1 },
    }, { returnDocument: 'after' });
    if (!order) {
        const current = await Checkout.findById(input._id);
        if (current?.ready === true) return current;
        throw fail(409, 'CHECKOUT_PREPARING', 'Đơn đang được chuẩn bị. Vui lòng thử lại sau ít giây.');
    }
    const owned = { _id: order._id, ready: false, preparationToken: token, preparationAbandonedAt: null };
    try {
        const ids = enrollmentIds(order);
        const issued = await Checkout.exists({ _id: { $ne: order._id }, status: { $ne: 'cancelled' }, ready: { $ne: false }, preparationAbandonedAt: null,
            $or: [{ enrollment: { $in: ids } }, { enrollments: { $in: ids } }] });
        if (issued) throw fail(409, 'ENROLLMENT_RESERVED', 'Khóa học đã có đơn thanh toán. Vui lòng mở Lịch sử đơn hàng.');
        if (!await claims.claim(enrollmentIds(order), order._id, order.student)) {
            throw fail(409, 'ENROLLMENT_RESERVED', 'Một khóa học đã có đơn khác. Vui lòng mở Lịch sử đơn hàng để tiếp tục đơn đó.');
        }
        if (order.coupon) {
            const coupon = await Coupon.findById(order.coupon);
            const reserved = coupon?.usedBy.some(entry => String(entry.checkout) === String(order._id))
                || coupon?.reservations?.some(entry => String(entry.checkout) === String(order._id) && entry.expiresAt > new Date());
            if (!reserved) {
                const courseId = order.kind === 'course' && !order.lineItems[0]?.course
                    ? (await require('../enrollments/model.js').findById(order.enrollment).select('course'))?.course : null;
                const courses = order.kind === 'cart' ? order.lineItems.filter(item => item.course).map(item => ({ _id: item.course, price: item.price }))
                    : [{ _id: order.lineItems[0]?.course || courseId, price: order.originalAmount }];
                const quote = await coupons.quote(order.couponCode, order.student, courses);
                if (String(quote.coupon._id) !== String(order.coupon) || quote.discount !== order.discountAmount) {
                    throw fail(409, 'COUPON_CHANGED', 'Mã giảm giá đã thay đổi. Vui lòng tạo lại thanh toán.');
                }
                await coupons.reserve(quote.coupon, order.student, order._id);
            }
        }
        const published = await Checkout.findOneAndUpdate(owned, { $set: { ready: true,
            ...(order.amount === 0 ? { status: 'paid', paidAt: new Date() } : { expiresAt: new Date(Date.now() + 30 * 60000) }) },
        $unset: { preparationToken: 1, preparationLockUntil: 1, preparationNextAttemptAt: 1, preparationError: 1 } }, { returnDocument: 'after' });
        if (!published) throw fail(409, 'CHECKOUT_PREPARING', 'Đơn vừa được xử lý ở nơi khác. Vui lòng tải lại.');
        return published;
    } catch (error) {
        if (error.code !== 'CHECKOUT_PREPARING' && [400, 404, 409].includes(error.status)) {
            // Keep a non-payable record for audit. Retire before releasing any
            // claims; an old request cannot publish with its fenced-out token.
            const retired = await Checkout.findOneAndUpdate(owned, { $set: { preparationAbandonedAt: new Date(),
                preparationError: error.code || 'PREPARATION_REJECTED', ...(order.enrollment ? { retiredEnrollment: order.enrollment } : {}) },
            $unset: { cartKey: 1, enrollment: 1, preparationToken: 1, preparationLockUntil: 1 } }, { returnDocument: 'after' });
            if (retired) {
                await cleanRetired({ ...order.toObject(), preparationAbandonedAt: retired.preparationAbandonedAt });
            }
        } else {
            await Checkout.updateOne(owned, { $set: { preparationNextAttemptAt: new Date(Date.now() + 30000), preparationError: 'PREPARATION_RETRY' },
                $unset: { preparationToken: 1, preparationLockUntil: 1 } });
        }
        throw error;
    }
}

async function recover() {
    const retired = await Checkout.find({ ...storeFilter, preparationAbandonedAt: { $ne: null }, preparationCleanedAt: null }).select('+retiredEnrollment').limit(10);
    for (const order of retired) { try { await cleanRetired(order); } catch { /* Retry cleanup without touching another order's claims. */ } }
    const orders = await Checkout.find({ ...storeFilter, ready: false, status: 'pending', preparationAbandonedAt: null,
        $or: [{ preparationNextAttemptAt: null }, { preparationNextAttemptAt: { $lte: new Date() } }] }).limit(10);
    for (const order of orders) {
        try { const ready = await prepare(order); if (ready.status === 'paid') await require('./service.js').fulfill(ready); }
        catch { /* Persistent state and the next worker tick keep retries safe. */ }
    }
}
module.exports = { prepare, recover };
