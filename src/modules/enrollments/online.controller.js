const crypto = require('crypto');
const mongoose = require('mongoose');
const Enrollment = require('./model.js');
const Course = require('../courses/model.js');
const Class = require('../classes/model.js');
const Checkout = require('../payments/checkout.model.js');
const Consultation = require('./consultation.model.js');
const payments = require('../payments/service.js');
const coupons = require('../payments/coupons.js');
const preparation = require('../payments/preparation.js');

const TYPES = { self_paced: 'online_self_paced', one_to_one: 'online_1v1', group: 'online_group' };
const fail = (res, status, message) => res.status(status).json({ message });
const endpoint = fn => async (req, res, next) => {
    try { await fn(req, res); } catch (error) {
        if (error.status) res.status(error.status);
        next(error);
    }
};
const ownedEnrollment = (req, id) => Enrollment.findOne({ _id: id, student: req.user.id });

exports.request = endpoint(async (req, res) => {
    if (!require('../users/roles.js').isCustomer(req.user.role)) return fail(res, 403, 'Chức năng này dành cho tài khoản mua khóa học.');
    const { courseId, format, message } = req.body;
    if (!Object.hasOwn(TYPES, format) || !mongoose.isValidObjectId(courseId)) return fail(res, 400, 'Khóa học hoặc hình thức không hợp lệ.');
    const course = await Course.findById(courseId);
    if (!course || !course.onlineFormats.includes(format)) return fail(res, 400, 'Khóa học không hỗ trợ hình thức này.');
    const text = String(message || '').trim();
    if (text.length > 2000 || (format === 'group' && !text)) return fail(res, 400, 'Vui lòng nhập tin nhắn tư vấn (tối đa 2000 ký tự).');
    // Deterministic id makes retries/concurrent clicks reuse the same enrollment.
    const id = crypto.createHash('sha256').update(`${req.user.id}:${course._id}:${format}`).digest('hex').slice(0, 24);
    let enrollment;
    try {
        enrollment = await Enrollment.findOneAndUpdate({ _id: id }, { $setOnInsert: {
            course: courseId, student: req.user.id, enrollmentType: TYPES[format], status: 'pending',
        } }, { upsert: true, new: true, runValidators: true });
    } catch (error) {
        if (error.code !== 11000) throw error;
        enrollment = await Enrollment.findById(id);
    }
    if (enrollment.status === 'cancelled') return fail(res, 409, 'Đăng ký đã bị hủy. Vui lòng liên hệ admin.');
    if (format !== 'self_paced') {
        try {
            await Consultation.updateOne({ enrollment: enrollment._id }, { $setOnInsert: {
                enrollment: enrollment._id, student: req.user.id, course: courseId,
                messages: [{ sender: req.user.id, role: req.user.role, text: text || 'Tôi muốn được tư vấn lịch học online 1 kèm 1.' }],
            } }, { upsert: true, runValidators: true });
        } catch (error) { if (error.code !== 11000) throw error; }
    }
    res.status(201).json(enrollment);
});

exports.mine = endpoint(async (req, res) => {
    await require('../payments/expiry.js').expireDue({ student: req.user.id });
    const enrollments = await Enrollment.find({ student: req.user.id, enrollmentType: { $in: Object.values(TYPES) } })
        .populate('course', 'title price duration').populate('classId', 'name schedule teacher mode').sort({ createdAt: -1 });
    const orders = await Checkout.find({ student: req.user.id, ready: { $ne: false } }).sort({ createdAt: 1, _id: 1 });
    const byEnrollment = new Map(orders.flatMap(order => (order.kind === 'cart' ? order.enrollments : [order.enrollment || order.cancelledEnrollment])
        .map(id => [String(id), payments.serializeCheckout(order)])));
    const live = enrollments.some(item => ['online_1v1', 'online_group'].includes(item.enrollmentType));
    const debts = live ? await require('../tuition/access.js').debts(req.user.id) : [];
    res.json(enrollments.map(item => ({ ...item.toObject(), checkout: byEnrollment.get(String(item._id)) || null,
        tuitionBlocked: require('../tuition/access.js').blocked(item, debts) })));
});

exports.checkout = endpoint(async (req, res) => {
    const enrollment = await ownedEnrollment(req, req.params.id);
    if (!enrollment || !Object.values(TYPES).includes(enrollment.enrollmentType)) return fail(res, 404, 'Không tìm thấy đăng ký online.');
    if (enrollment.status === 'cancelled') return fail(res, 400, 'Đăng ký đã bị hủy.');
    if (['online_1v1', 'online_group'].includes(enrollment.enrollmentType)) return res.status(409).json({
        code: 'MONTHLY_TUITION', message: 'Hình thức này đóng học phí theo tháng. Vui lòng xem thông báo học phí của admin.', paymentPath: '/student/tuition',
    });
    if (enrollment.enrollmentType === 'online_group' && !enrollment.classId) return fail(res, 409, 'Admin sẽ tư vấn và xếp lớp trước khi thanh toán.');
    let order = await Checkout.findOne({ student: req.user.id, status: { $ne: 'cancelled' }, preparationAbandonedAt: null, $or: [{ enrollment: enrollment._id }, { enrollments: enrollment._id }] });
    order = await require('../payments/expiry.js').expire(order);
    if (order?.status === 'cancelled') order = null;
    const couponCode = req.body?.couponCode?.trim().toUpperCase();
    if (order && couponCode && order.couponCode !== couponCode) return fail(res, 409, 'QR đã tạo được giữ nguyên số tiền. Không thể đổi mã cho đơn này.');
    if (!order) {
        if (enrollment.status !== 'pending' || enrollment.activatedAt) return fail(res, 409, 'Khóa học đã được đăng ký. Vui lòng kiểm tra Lịch sử đơn hàng.');
        const config = payments.paymentConfig();
        const course = await Course.findById(enrollment.course);
        if (!course || !Number.isSafeInteger(course.price) || course.price < 0) return fail(res, 400, 'Giá khóa học không hợp lệ.');
        const quote = couponCode ? await coupons.quote(couponCode, req.user.id, [{ _id: enrollment.course, price: course.price }]) : null;
        const amount = quote ? quote.finalAmount : course.price;
        const checkoutId = new mongoose.Types.ObjectId();
        try {
            order = await Checkout.create({ _id: checkoutId, enrollment: enrollment._id, student: req.user.id, ready: false,
                reference: payments.code(), amount, originalAmount: course.price, ...config,
                lineItems: [{ course: enrollment.course, enrollment: enrollment._id, title: course.title, price: course.price }],
                ...(quote ? { coupon: quote.coupon._id, couponCode: quote.coupon.code, discountAmount: quote.discount } : {}),
            });
        } catch (error) {
            if (error.code !== 11000) throw error;
            order = await Checkout.findOne({ student: req.user.id, status: { $ne: 'cancelled' }, preparationAbandonedAt: null, $or: [{ enrollment: enrollment._id }, { enrollments: enrollment._id }] });
            if (!order) throw error;
        }
    }
    order = await preparation.prepare(order);
    if (order.status === 'paid') await payments.fulfill(order);
    res.json(payments.serializeCheckout(order));
});

exports.webhook = endpoint(async (req, res) => {
    const secret = process.env.SEPAY_WEBHOOK_API_KEY;
    if (!secret) return fail(res, 503, 'Webhook chưa được cấu hình.');
    const actual = Buffer.from(req.get('authorization') || '');
    const expected = Buffer.from(`Apikey ${secret}`);
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return fail(res, 401, 'Webhook không hợp lệ.');
    try { await require('../payments/transactions.js').receive(req.body); }
    catch (error) {
        if (error.status === 400) throw error;
        throw Object.assign(new Error('Chưa xử lý được giao dịch. Vui lòng để SePay thử lại.'), { status: 503 });
    }
    // ACK only after the event is durable. Email remains outside this response.
    res.json({ success: true });
});

exports.activate = endpoint(async (req, res) => {
    const value = String(req.body.code || '').trim().toUpperCase();
    if (!/^GC[A-F0-9]{20}$/.test(value)) return fail(res, 400, 'Mã khóa học không hợp lệ.');
    const enrollment = await Enrollment.findOneAndUpdate({ student: req.user.id, accessCode: value, status: 'confirmed' },
        { $set: { activatedAt: new Date() } }, { new: true });
    if (!enrollment) return fail(res, 400, 'Mã không thuộc tài khoản này hoặc chưa được thanh toán.');
    res.json({ message: 'Đã kích hoạt khóa học.', enrollmentId: enrollment._id, courseId: enrollment.course, enrollmentType: enrollment.enrollmentType });
});

exports.resend = endpoint(async (req, res) => {
    const order = await Checkout.findOne({ $or: [{ enrollment: req.params.id }, { enrollments: req.params.id }], student: req.user.id, status: 'paid' });
    if (!order) return fail(res, 404, 'Không tìm thấy thanh toán.');
    if (order.emailSentAt && Date.now() - order.emailSentAt.getTime() < 60000) return fail(res, 429, 'Vui lòng đợi một phút trước khi gửi lại.');
    await require('../payments/mail-delivery.js').queueResend(order);
    res.json({ message: 'Email đã được đưa vào hàng đợi gửi.' });
});

exports.content = endpoint(async (req, res) => {
    const enrollment = await ownedEnrollment(req, req.params.id);
    if (!require('../users/roles.js').isCustomer(req.user.role) || !enrollment || enrollment.enrollmentType !== 'online_self_paced'
        || enrollment.status !== 'confirmed' || !enrollment.activatedAt) return fail(res, 403, 'Vui lòng thanh toán và kích hoạt đúng khóa tự học trước khi xem bài giảng.');
    if (!await require('../tuition/access.js').enrollmentAccess(req, res, enrollment)) return;
    res.set('Cache-Control', 'private, no-store');
    const course = await Course.findById(enrollment.course).select('+lessons');
    if (!course) return fail(res, 404, 'Khóa học không còn tồn tại.');
    const cls = enrollment.classId ? await Class.findOne({ _id: enrollment.classId, students: req.user.id })
        .select('+meetingUrl').populate('teacher', 'name') : null;
    const lessons = course.lessons.map(lesson => {
        const data = lesson.toObject ? lesson.toObject() : { ...lesson };
        delete data.videoFile;
        return data;
    });
    res.json({ title: course.title, lessons, class: cls });
});

exports.adminContent = endpoint(async (req, res) => {
    const course = await Course.findById(req.params.id).select('+lessons');
    if (!course) return fail(res, 404, 'Không tìm thấy khóa học.');
    res.json(course);
});

exports.adminOrders = endpoint(async (req, res) => {
    const orders = await Checkout.find({ kind: { $in: ['course', 'cart'] }, ready: { $ne: false } }).populate('student', 'name email')
        .populate({ path: 'enrollment', select: 'course enrollmentType activatedAt', populate: { path: 'course', select: 'title' } })
        .populate({ path: 'cancelledEnrollment', select: 'course enrollmentType activatedAt', populate: { path: 'course', select: 'title' } })
        .sort({ createdAt: -1 }).limit(500);
    res.json(orders.map(order => ({ ...payments.serializeCheckout(order), student: order.student,
        emailAttempts: order.emailAttempts, course: (order.enrollment || order.cancelledEnrollment)?.course,
        enrollmentType: (order.enrollment || order.cancelledEnrollment)?.enrollmentType, activatedAt: (order.enrollment || order.cancelledEnrollment)?.activatedAt })));
});

exports.conversations = endpoint(async (req, res) => {
    const filter = req.user.role === 'admin' ? {} : { student: req.user.id };
    res.json(await Consultation.find(filter).populate('student', 'name email')
        .populate('course', 'title').populate('enrollment', 'classId enrollmentType status')
        .select('-messages').sort({ updatedAt: -1 }));
});

const conversationFor = req => Consultation.findOne({ _id: req.params.id,
    ...(req.user.role === 'admin' ? {} : { student: req.user.id }) });

exports.conversation = endpoint(async (req, res) => {
    const thread = await conversationFor(req).populate('student', 'name email').populate('course', 'title')
        .populate('enrollment', 'classId enrollmentType status');
    if (!thread) return fail(res, 404, 'Không tìm thấy hội thoại.');
    res.json(thread);
});

exports.message = endpoint(async (req, res) => {
    const text = String(req.body.text || '').trim();
    if (!text || text.length > 2000) return fail(res, 400, 'Tin nhắn cần từ 1 đến 2000 ký tự.');
    const thread = await Consultation.findOneAndUpdate({ _id: req.params.id,
        ...(req.user.role === 'admin' ? {} : { student: req.user.id }),
        'messages.499': { $exists: false } },
    { $push: { messages: { sender: req.user.id, role: req.user.role, text, sentAt: new Date() } } },
    { new: true, runValidators: true });
    if (!thread) return fail(res, 404, 'Không tìm thấy hội thoại hoặc hội thoại đã đạt giới hạn tin nhắn.');
    if (req.user.role === 'admin') {
        await Consultation.updateOne({ _id: thread._id, status: 'new' }, { $set: { status: 'advising' } });
    }
    res.json(thread);
});

exports.assign = endpoint(async (req, res) => {
    const thread = await Consultation.findById(req.params.id);
    if (!thread) return fail(res, 404, 'Không tìm thấy hội thoại.');
    const lock = new Date(Date.now() + 60000);
    const enrollment = await Enrollment.findOneAndUpdate({ _id: thread.enrollment,
        $or: [{ classAssignmentLockUntil: null }, { classAssignmentLockUntil: { $lt: new Date() } }] },
    { $set: { classAssignmentLockUntil: lock } }, { new: true });
    if (!enrollment) return fail(res, 409, 'Đăng ký đang được xử lý hoặc không còn tồn tại. Vui lòng thử lại.');
    try {
        const cls = await Class.findById(req.body.classId);
        if (enrollment.status === 'cancelled' || !cls || cls.mode !== 'online' || cls.status === 'finished'
            || !cls.teacher || String(cls.course) !== String(thread.course)
            || (enrollment.enrollmentType === 'online_1v1' && cls.maxStudents !== 1)) {
            return fail(res, 400, 'Chọn lớp online cùng khóa học, có giảng viên và chưa kết thúc (lớp 1–1 có sĩ số tối đa 1).');
        }
        if (enrollment.classId && String(enrollment.classId) !== String(cls._id)) return fail(res, 409, 'Học viên đã được xếp lớp. Vui lòng xử lý lớp cũ trước.');
        // Reserve a place while the student completes payment; never overbook.
        if (!cls.students.some(id => String(id) === String(thread.student))) {
            const added = await Class.updateOne({ _id: cls._id, status: { $ne: 'finished' },
                students: { $ne: thread.student }, $expr: { $lt: [{ $size: '$students' }, '$maxStudents'] } },
            { $addToSet: { students: thread.student } });
            if (!added.modifiedCount) return fail(res, 409, 'Lớp đã đầy.');
        }
        enrollment.classId = cls._id;
        await enrollment.save();
        await require('../tuition/model.js').updateMany({ enrollment: enrollment._id, class: null },
            { $set: { class: cls._id, className: cls.name } });
        thread.status = 'assigned';
        await thread.save();
        res.json({ message: 'Đã xếp lớp online. Tạo thông báo học phí tháng để học viên thanh toán và tự mở quyền học.' });
    } finally {
        await Enrollment.updateOne({ _id: thread.enrollment, classAssignmentLockUntil: lock },
            { $unset: { classAssignmentLockUntil: 1 } });
    }
});
