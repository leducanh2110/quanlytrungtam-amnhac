const crypto = require('crypto');
const MonthlyFee = require('./model.js');
const Enrollment = require('../enrollments/model.js');
const Class = require('../classes/model.js');
const User = require('../users/model.js');
const Course = require('../courses/model.js');
const { types, id } = require('./access.js');
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const dueDate = value => new Date(`${value}T23:59:59.999+07:00`);

const targets = async ({ classId, enrollmentId }) => {
    if (classId) {
        const cls = await Class.findById(classId);
        if (!cls) fail('Không tìm thấy lớp học.', 404);
        const [students, enrollments, course] = await Promise.all([
            User.find({ _id: { $in: cls.students }, role: { $in: ['guest', 'student'] } }).select('name email').lean(),
            Enrollment.find({ classId, status: { $in: ['pending', 'confirmed'] },
                enrollmentType: { $in: cls.mode === 'online' ? ['online_1v1', 'online_group'] : ['offline_class', 'offline_1v1'] } }).lean(),
            Course.findById(cls.course).select('title'),
        ]);
        if (!course || !students.length) fail('Lớp chưa có học viên hợp lệ hoặc khóa học không còn tồn tại.');
        const result = [];
        for (const student of students) {
            let enrollment = enrollments.find(item => id(item.student) === id(student));
            if (cls.mode === 'online' && !enrollment) {
                const key = crypto.createHash('sha256').update(`monthly:${id(cls)}:${id(student)}`).digest('hex').slice(0, 24);
                try { enrollment = await Enrollment.findOneAndUpdate({ _id: key }, { $setOnInsert: {
                    student: student._id, course: cls.course, classId: cls._id, status: 'pending',
                    enrollmentType: cls.maxStudents === 1 ? 'online_1v1' : 'online_group',
                } }, { upsert: true, new: true, runValidators: true }); }
                catch (error) { if (error.code !== 11000) throw error; enrollment = await Enrollment.findById(key); }
                if (!enrollment) fail('Đang xử lý đăng ký học. Vui lòng thử lại.', 409);
                if (enrollment.status === 'cancelled') continue;
            }
            result.push({ targetKey: `class:${id(cls)}:${id(student)}`, student: student._id, course: cls.course,
                class: cls._id, enrollment: enrollment?._id,
                enrollmentType: enrollment?.enrollmentType || 'offline_class',
                studentName: student.name, studentEmail: student.email, courseTitle: course.title, className: cls.name });
        }
        if (!result.length) fail('Không có đăng ký hợp lệ để tạo học phí.');
        return result;
    }
    const enrollment = await Enrollment.findById(enrollmentId);
    if (!enrollment || !types.includes(enrollment.enrollmentType) || enrollment.status === 'cancelled') fail('Chọn đăng ký có giảng viên còn hiệu lực.', 400);
    if (enrollment.enrollmentType.startsWith('offline') && enrollment.status !== 'confirmed') fail('Duyệt đăng ký offline trước khi tạo học phí.');
    if (enrollment.enrollmentType === 'online_group' && !enrollment.classId) fail('Xếp lớp online trước khi tạo học phí theo lớp.');
    const [student, course, cls] = await Promise.all([
        User.findById(enrollment.student).select('name email role'), Course.findById(enrollment.course).select('title'),
        enrollment.classId ? Class.findById(enrollment.classId) : null,
    ]);
    if (!student || !require('../users/roles.js').isCustomer(student.role) || !course || (enrollment.classId && (!cls || !cls.students.some(value => id(value) === id(student))))) fail('Tài khoản, khóa học hoặc thành viên lớp không còn hợp lệ.');
    return [{ targetKey: cls ? `class:${id(cls)}:${id(student)}` : `enrollment:${id(enrollment)}`,
        student: student._id, course: course._id, class: cls?._id, enrollment: enrollment._id,
        enrollmentType: enrollment.enrollmentType, studentName: student.name, studentEmail: student.email,
        courseTitle: course.title, className: cls?.name || 'Học 1 kèm 1' }];
};

const create = async (data, adminId) => {
    const members = await targets(data);
    const fees = [], conflicts = []; let created = 0, existing = 0;
    for (const member of members) {
        const filter = { targetKey: member.targetKey, period: data.period };
        let result;
        try {
            result = await MonthlyFee.updateOne(filter, { $setOnInsert: { ...member, title: data.title,
                period: data.period, amount: data.amount, dueDate: dueDate(data.dueDate), createdBy: adminId } },
            { upsert: true, runValidators: true, setDefaultsOnInsert: true });
        } catch (error) { if (error.code !== 11000) throw error; result = {}; }
        const fee = await MonthlyFee.findOne(filter) || (member.enrollment
            ? await MonthlyFee.findOne({ enrollment: member.enrollment, period: data.period }) : null);
        if (!fee) fail('Đang xử lý học phí. Vui lòng thử lại.', 409);
        if (result.upsertedCount) created++;
        else if (fee.amount !== data.amount || fee.dueDate.getTime() !== dueDate(data.dueDate).getTime()) conflicts.push(member.studentName);
        else existing++;
        fees.push(fee._id);
    }
    return { created, existing, conflicts, feeIds: fees,
        message: `Đã tạo ${created} thông báo học phí; ${existing} thông báo đã có.${conflicts.length ? ` ${conflicts.length} học viên đã có học phí tháng này với số tiền/hạn nộp khác, hệ thống giữ nguyên.` : ''}` };
};

const fulfill = async order => {
    if (order.status !== 'paid') return;
    const fee = await MonthlyFee.findById(order.tuition);
    if (!fee || id(fee.student) !== id(order.student) || fee.amount !== order.amount) fail('Thông tin học phí và đơn thanh toán không khớp.', 409);
    const paidAt = order.paidAt || new Date();
    await MonthlyFee.updateOne({ _id: fee._id, status: 'pending' }, { $set: { status: 'paid', paidAt, checkout: order._id } });
    if (fee.enrollment && fee.enrollmentType.startsWith('online')) {
        // Payment never re-adds someone removed from a class or revives a cancelled registration.
        if (fee.class && !await Class.exists({ _id: fee.class, students: fee.student })) return;
        await Enrollment.updateOne({ _id: fee.enrollment, student: fee.student, status: { $in: ['pending', 'confirmed'] } },
            { $set: { status: 'confirmed' }, $min: { activatedAt: paidAt } });
    }
};

const sendNotice = async feeId => {
    const now = new Date();
    const fee = await MonthlyFee.findOneAndUpdate({ _id: feeId, noticeSentAt: null,
        $or: [{ noticeLockUntil: null }, { noticeLockUntil: { $lt: now } }] },
    { $set: { noticeLockUntil: new Date(Date.now() + 120000) }, $inc: { noticeAttempts: 1 } }, { new: true });
    if (!fee) return;
    try {
        const user = await User.findById(fee.student).select('name email');
        if (!user) throw new Error('Recipient unavailable');
        await require('../../shared/mail/transport.js').send({ from: process.env.SMTP_FROM, to: user.email,
            messageId: `<tuition-notice-${fee._id}@guitar-center.local>`,
            subject: `Thông báo học phí ${fee.period}: ${fee.courseTitle}`,
            text: `Xin chào ${user.name},\n\n${fee.title}\nKhóa học: ${fee.courseTitle}\nLớp: ${fee.className}\nTháng: ${fee.period}\nSố tiền: ${fee.amount.toLocaleString('vi-VN')}đ\nHạn nộp: ${fee.dueDate.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}\n\nNếu đã thanh toán, vui lòng bỏ qua thông báo này và không chuyển lại.\nThanh toán QR tại: ${process.env.APP_URL?.replace(/\/$/, '')}/student/tuition?fee=${fee._id}\n\nNếu quá hạn chưa thanh toán, quyền học tương ứng sẽ tạm dừng. Quyền học mở lại khi không còn khoản học phí quá hạn.`,
        });
        await MonthlyFee.updateOne({ _id: fee._id }, { $set: { noticeSentAt: new Date() }, $unset: { noticeLockUntil: 1 } });
    } catch {
        await MonthlyFee.updateOne({ _id: fee._id }, { $set: { noticeNextAttemptAt: new Date(Date.now() + Math.min(3600000, 30000 * 2 ** Math.min(fee.noticeAttempts, 7))) }, $unset: { noticeLockUntil: 1 } });
    }
};
const startNoticeWorker = () => {
    let running = false, stopping = false;
    const timer = setInterval(async () => {
        if (running || stopping) return; running = true;
        try {
            const fees = await MonthlyFee.find({ noticeSentAt: null, noticeNextAttemptAt: { $lte: new Date() } }).select('_id').limit(10);
            for (const fee of fees) { if (stopping) break; await sendNotice(fee._id); }
        } catch { console.error('Tuition notice worker will retry'); }
        finally { running = false; }
    }, 15000);
    timer.unref();
    timer.stop = async () => { stopping = true; clearInterval(timer); while (running) await new Promise(resolve => setTimeout(resolve, 50)); };
    return timer;
};
module.exports = { create, targets, dueDate, fulfill, sendNotice, startNoticeWorker };
