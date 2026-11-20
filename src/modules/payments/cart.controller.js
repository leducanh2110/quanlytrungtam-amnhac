const crypto = require('crypto');
const mongoose = require('mongoose');
const Course = require('../courses/model.js');
const Enrollment = require('../enrollments/model.js');
const Checkout = require('./checkout.model.js');
const Coupon = require('./coupon.model.js');
const coupons = require('./coupons.js');
const claims = require('./claims.js');
const payments = require('./service.js');
const tabPurchases = require('../tabs/purchases.js');
const endpoint = require('../../shared/utils/endpoint.js');
const error = (status, message) => { throw Object.assign(new Error(message), { status }); };

exports.getOrder = endpoint(async (req, res) => {
    const order = await Checkout.findOne({ _id: req.params.id, student: req.user.id, kind: 'cart', ready: true });
    if (!order) return res.status(404).json({ message: 'Không tìm thấy đơn giỏ hàng.' });
    if (order.status === 'paid') await payments.fulfill(order);
    res.json(payments.serializeCheckout(order));
});

exports.checkout = endpoint(async (req, res) => {
    if (!Array.isArray(req.body.items) || req.body.items.some(item => !item || (item.courseId ? item.format !== 'self_paced' || item.productId : !item.productId))) {
        error(400, 'Vui lòng chọn hình thức video và tài liệu trước khi thanh toán giỏ hàng.');
    }
    const ids = [...new Set(req.body.items.filter(item => item.courseId).map(item => item.courseId.toLowerCase()))].sort();
    const tabIds = [...new Set(req.body.items.filter(item => item.productId).map(item => item.productId.toLowerCase()))].sort();
    if (!ids.length) error(400, 'Giỏ chỉ có tab / bản nhạc: vui lòng nhập email tại mục thanh toán tab.');
    const couponCode = req.body.couponCode?.trim().toUpperCase();
    const cartKey = crypto.createHash('sha256').update(`${req.user.id}:${ids.join(',')}${tabIds.length ? `:tabs:${tabIds.join(',')}` : ''}`).digest('hex');
    let order = await Checkout.findOne({ cartKey, student: req.user.id });
    if (order && couponCode && order.couponCode !== couponCode) error(409, 'Giỏ này đã có QR với số tiền cố định. Vui lòng tiếp tục thanh toán đơn cũ.');
    if (!order) {
        const courses = await Course.find({ _id: { $in: ids } });
        if (courses.length !== ids.length) error(400, 'Một số khóa học không còn tồn tại. Hãy cập nhật giỏ hàng.');
        if (courses.some(course => !course.onlineFormats.includes('self_paced'))) error(400, 'Giỏ hàng chỉ áp dụng cho khóa video và tài liệu có sẵn.');
        if (courses.some(course => !Number.isSafeInteger(course.price) || course.price < 0)) error(400, 'Giá khóa học không hợp lệ.');
        const digitalItems = tabIds.length ? await tabPurchases.snapshot(tabIds) : [];
        const total = [...courses, ...digitalItems].reduce((sum, item) => sum + item.price, 0);
        if (!Number.isSafeInteger(total)) error(400, 'Tổng tiền vượt giới hạn.');
        const config = payments.paymentConfig();
        const quote = couponCode ? await coupons.quote(couponCode, req.user.id, courses) : null;
        const enrollments = [];
        for (const course of courses) {
            const id = crypto.createHash('sha256').update(`${req.user.id}:${course._id}:self_paced`).digest('hex').slice(0, 24);
            let enrollment;
            try { enrollment = await Enrollment.findOneAndUpdate({ _id: id }, { $setOnInsert: {
                course: course._id, student: req.user.id, enrollmentType: 'online_self_paced', status: 'pending',
            } }, { upsert: true, new: true, runValidators: true }); }
            catch (err) { if (err.code !== 11000) throw err; enrollment = await Enrollment.findById(id); }
            if (enrollment.status !== 'pending' || enrollment.activatedAt) error(409, `Khóa học "${course.title}" đã được mua hoặc đăng ký đã hủy. Hãy bỏ khỏi giỏ.`);
            enrollments.push(enrollment);
        }
        const enrollmentIds = enrollments.map(item => item._id);
        const existing = await Checkout.findOne({ student: req.user.id, $or: [{ enrollment: { $in: enrollmentIds } }, { enrollments: { $in: enrollmentIds } }] });
        if (existing) {
            if (existing.cartKey === cartKey) order = existing;
            else error(409, 'Một khóa học đã có đơn thanh toán. Vào Khóa học online để tiếp tục đơn đó hoặc bỏ khóa học khỏi giỏ.');
        } else {
            try {
                order = await Checkout.create({ _id: new mongoose.Types.ObjectId(), kind: 'cart', ready: false, cartKey,
                    student: req.user.id, enrollments: enrollmentIds,
                    lineItems: courses.map(course => ({ course: course._id, title: course.title, price: course.price,
                        enrollment: enrollments.find(item => String(item.course) === String(course._id))._id })).concat(tabPurchases.publicItems({ digitalItems })),
                    ...(digitalItems.length ? { digitalItems, digitalAmount: digitalItems.reduce((sum, item) => sum + item.price, 0) } : {}),
                    originalAmount: total, amount: total - (quote?.discount || 0),
                    ...(quote ? { coupon: quote.coupon._id, couponCode: quote.coupon.code, discountAmount: quote.discount } : {}),
                    reference: payments.code(), ...config,
                });
            } catch (err) {
                if (err.code !== 11000) throw err;
                order = await Checkout.findOne({ cartKey, student: req.user.id }); if (!order) throw err;
            }
        }
    }
    if (order.ready === false) {
        try {
            if (!await claims.claim(order.enrollments, order._id)) error(409, 'Một khóa học đang được thanh toán ở đơn khác. Vui lòng thử lại.');
            if (order.coupon) {
                const coupon = await Coupon.findById(order.coupon);
                const reserved = coupon?.usedBy.some(entry => String(entry.checkout) === String(order._id));
                if (!reserved) {
                    const quote = await coupons.quote(order.couponCode, req.user.id, order.lineItems.filter(item => item.course).map(item => ({ _id: item.course, price: item.price })));
                    if (String(quote.coupon._id) !== String(order.coupon) || quote.discount !== order.discountAmount) error(409, 'Mã giảm giá vừa thay đổi. Hãy áp dụng lại.');
                    await coupons.reserve(quote.coupon, req.user.id, order._id);
                }
            }
            order.ready = true;
            if (order.amount === 0) { order.status = 'paid'; order.paidAt = new Date(); }
            await order.save();
        } catch (err) {
            // Only clean up an unfinished order that has never exposed a payable QR.
            const removed = await Checkout.deleteOne({ _id: order._id, ready: false, status: 'pending' });
            if (removed.deletedCount) {
                await claims.release(order.enrollments, order._id);
                if (order.coupon) await coupons.release(order.coupon, order._id);
            }
            throw err;
        }
    }
    if (order.status === 'paid') await payments.fulfill(order);
    res.json(payments.serializeCheckout(order));
});
