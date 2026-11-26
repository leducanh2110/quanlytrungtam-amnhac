const crypto = require('crypto');
const tabPurchases = require('../tabs/purchases.js');
const Checkout = require('./checkout.model.js');
const Enrollment = require('../enrollments/model.js');
const User = require('../users/model.js');
const Course = require('../courses/model.js');

const code = () => `GC${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
const paymentConfig = () => {
    const groups = [
        { name: 'SePay', keys: ['SEPAY_ACCOUNT_NUMBER', 'SEPAY_BANK', 'SEPAY_WEBHOOK_API_KEY'] },
        { name: 'gửi email', keys: require('../../shared/mail/config.js').requiredNames() },
        { name: 'địa chỉ website', keys: ['APP_URL'] },
    ];
    const missing = groups.map(group => ({ ...group,
        keys: group.keys.filter(key => !process.env[key]?.trim()),
    })).filter(group => group.keys.length);
    if (missing.length) {
        // Only configuration names are included, never credentials or their values.
        const details = missing.map(group => `${group.name} (${group.keys.join(', ')})`).join('; ');
        const error = new Error(`Thanh toán chưa sẵn sàng: thiếu cấu hình ${details}. Vui lòng liên hệ admin.`);
        error.status = 503;
        error.expose = true;
        throw error;
    }
    const config = {
        accountNumber: process.env.SEPAY_ACCOUNT_NUMBER,
        bank: process.env.SEPAY_BANK,
        accountName: process.env.SEPAY_ACCOUNT_NAME || '',
    };
    return config;
};

const serializeCheckout = order => ({
    _id: order._id, enrollment: order.enrollment || order.cancelledEnrollment, amount: order.amount,
    originalAmount: order.originalAmount ?? order.amount, discountAmount: order.discountAmount || 0,
    couponCode: order.couponCode,
    kind: order.kind, enrollments: order.enrollments,
    ready: order.ready !== false,
    lineItems: order.lineItems?.length ? order.lineItems : order.kind === 'digital' ? tabPurchases.publicItems(order) : order.lineItems,
    reference: order.reference, status: require('./expiry.js').expired(order) ? 'cancelled' : order.status, paidAt: order.paidAt,
    cancelledAt: order.cancelledAt, cancellationReason: order.cancellationReason,
    emailSentAt: order.emailSentAt, accountNumber: order.accountNumber,
    emailDeliveryState: order.emailDeliveryState, emailWarnings: order.emailWarnings,
    bank: order.bank, accountName: order.accountName,
    expiresAt: require('./expiry.js').deadline(order),
    paymentState: order.ready === false ? 'preparing' : order.status === 'paid' ? 'paid' : order.status === 'cancelled' || require('./expiry.js').expired(order) ? 'cancelled' : 'pending',
    qrUrl: order.ready !== false && !order.preparationAbandonedAt && order.status === 'pending' && order.amount > 0 && !require('./expiry.js').expired(order)
        ? `https://vietqr.app/img?${new URLSearchParams({ acc: order.accountNumber,
            bank: order.bank, amount: String(order.amount), des: order.reference })}` : null,
});

// Safe to replay after a crash between recording payment and granting access.
const fulfill = async order => {
    if (order.status === 'paid') await require('./coupons.js').commit(order);
    if (order.kind === 'tuition') {
        if (order.status === 'paid') {
            await require('../tuition/service.js').fulfill(order);
            await require('../users/roles.js').promote(order.student, order.paidAt);
        }
        return;
    }
    if (order.kind === 'digital') return;
    if (order.status !== 'paid') return;
    if (order.kind === 'cart') {
        for (const enrollment of order.enrollments) await fulfill({ kind: 'course', status: 'paid', enrollment });
        if (order.enrollments.length) await require('../users/roles.js').promote(order.student, order.paidAt);
        return;
    }
    await Enrollment.updateOne({ _id: order.enrollment, status: { $ne: 'cancelled' } },
        { $set: { status: 'confirmed' } });
    await Enrollment.updateOne({ _id: order.enrollment, accessCode: { $exists: false } },
        { $set: { accessCode: code() } });
    await require('../users/roles.js').promote(order.student, order.paidAt);
};

const sendMail = require('../../shared/mail/transport.js').send;
const buildMail = async order => {
        let mail;
        if (order.kind === 'tuition') {
            await fulfill(order);
            const fee = await require('../tuition/model.js').findById(order.tuition);
            const user = await User.findById(order.student);
            if (!fee || !user) throw new Error('Tuition recipient unavailable');
            mail = { from: process.env.SMTP_FROM, to: user.email,
                messageId: `<tuition-receipt-${order._id}@guitar-center.local>`,
                subject: `Đã nhận học phí ${fee.period}: ${fee.courseTitle}`,
                text: `Xin chào ${user.name},\n\nĐã xác nhận học phí ${fee.period}.\n${fee.title}\nKhóa học: ${fee.courseTitle}\nLớp: ${fee.className}\nSố tiền: ${order.amount.toLocaleString('vi-VN')}đ\nMã đơn: ${order.reference}\n\nXem học phí và quyền học: ${process.env.APP_URL?.replace(/\/$/, '')}/student/tuition\nQuyền học tự mở lại khi không còn khoản học phí quá hạn. Không cần nhập lại mã khóa học cho học phí tháng.`,
            };
        } else if (order.kind === 'digital') {
            if (!order.customerEmail) throw new Error('Delivery unavailable');
            const bundle = await tabPurchases.emailBundle(order);
            await Checkout.updateOne({ _id: order._id }, { $set: { emailWarnings: bundle.warnings || [] } });
            const items = tabPurchases.itemsOf(order);
            mail = {
                from: process.env.SMTP_FROM, to: order.customerEmail,
                messageId: `<tabs-${order._id}@guitar-center.local>`,
                subject: items.length === 1 ? `Tab / bản nhạc: ${items[0].title}` : `${items.length} tab / bản nhạc · ${order.reference}`,
                text: `Xin chào ${order.customerName || 'bạn'},\n\nThanh toán đã được xác nhận.\nMã đơn: ${order.reference}\n\n${bundle.text}`,
                attachments: bundle.attachments,
            };
        } else if (order.kind === 'cart') {
            await fulfill(order);
            const enrollments = await Enrollment.find({ _id: { $in: order.enrollments }, student: order.student }).select('+accessCode');
            const user = await User.findById(order.student);
            if (!user || enrollments.length !== order.enrollments.length || enrollments.some(item => item.status !== 'confirmed' || !item.accessCode)) throw new Error('Enrollment unavailable');
            const lines = enrollments.map(item => `${order.lineItems.find(line => String(line.enrollment) === String(item._id))?.title || 'Khóa học'}: ${item.accessCode}`);
            mail = { from: process.env.SMTP_FROM, to: user.email, messageId: `<cart-${order._id}@guitar-center.local>`,
                subject: 'Mã tham gia các khóa học DAT music center',
                text: `Xin chào ${user.name},\n\nĐơn ${order.reference} đã được thanh toán.\n${lines.join('\n')}\n\nĐăng nhập bằng tài khoản ${user.email} và nhập từng mã tại:\n${process.env.APP_URL?.replace(/\/$/, '')}/activate`,
            };
            if (order.digitalItems?.length) {
                const bundle = await tabPurchases.emailBundle(order);
                await Checkout.updateOne({ _id: order._id }, { $set: { emailWarnings: bundle.warnings || [] } });
                mail.subject = `Khóa học & tab / bản nhạc · ${order.reference}`;
                mail.text += `\n\nTài liệu và video đã mua:\n\n${bundle.text}`;
                mail.attachments = bundle.attachments;
            }
        } else {
            await fulfill(order);
            const enrollment = await Enrollment.findById(order.enrollment).select('+accessCode');
            if (!enrollment || enrollment.status !== 'confirmed') throw new Error('Enrollment unavailable');
            const [user, course] = await Promise.all([User.findById(order.student), Course.findById(enrollment.course)]);
            if (!user || !course) throw new Error('Course or recipient unavailable');
            mail = {
                from: process.env.SMTP_FROM, to: user.email,
                messageId: `<course-${order._id}@guitar-center.local>`,
                subject: `Mã tham gia khóa học: ${course.title}`,
                text: `Xin chào ${user.name},\n\nThanh toán đã được xác nhận.\nKhóa học: ${course.title}\nMã tham gia: ${enrollment.accessCode}\n\nĐăng nhập bằng tài khoản ${user.email}, nhập mã tại:\n${process.env.APP_URL.replace(/\/$/, '')}/activate\n\nMã chỉ sử dụng được với tài khoản đã đăng ký.`,
            };
        }
        return mail;
};
const deliverEmail = orderId => require('./mail-delivery.js').deliver(orderId, buildMail);

let running = false;
const runMaintenance = async (stopping = () => false) => {
        if (running || stopping()) return { busy: true };
        running = true;
        try {
            for (const job of [() => require('./expiry.js').maintain(), () => require('./preparation.js').recover(), () => require('./coupons.js').expire(),
                () => require('./transactions.js').retryPending(), () => require('./reconciliation.js').sync()]) {
                if (stopping()) break;
                try { await job(); } catch { console.error('Payment maintenance deferred; durable state retained.'); }
            }
            const orders = await Checkout.find({ status: 'paid', emailSentAt: null, emailDeliveryState: { $ne: 'uncertain' },
                $or: [{ emailNextAttemptAt: null }, { emailNextAttemptAt: { $lte: new Date() } }] }).limit(10).select('_id');
            for (const order of orders) { if (stopping()) break; await deliverEmail(order._id); }
            return { completed: true };
        } catch { console.error('Payment email worker will retry'); }
        finally { running = false; }
};
const startEmailWorker = () => {
    let stopping = false;
    const timer = setInterval(() => runMaintenance(() => stopping), 15000);
    timer.unref();
    timer.stop = async () => { stopping = true; clearInterval(timer); while (running) await new Promise(resolve => setTimeout(resolve, 50)); };
    return timer;
};

module.exports = { code, paymentConfig, serializeCheckout, fulfill, deliverEmail, startEmailWorker, runMaintenance, sendMail };
