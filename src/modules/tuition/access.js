const MonthlyFee = require('./model.js');
const Enrollment = require('../enrollments/model.js');
const Class = require('../classes/model.js');
const types = ['offline_class', 'offline_1v1', 'online_1v1', 'online_group'];
const id = value => String(value?._id || value || '');
const debts = student => MonthlyFee.find({ student, status: 'pending', dueDate: { $lt: new Date() } }).select('class enrollment').lean();
const blocked = (enrollment, bills) => types.includes(enrollment.enrollmentType) && bills.some(bill =>
    (bill.enrollment && id(bill.enrollment) === id(enrollment)) || (bill.class && enrollment.classId && id(bill.class) === id(enrollment.classId)));
const deny = res => {
    res.status(403).json({ code: 'TUITION_OVERDUE', message: 'Học phí đã quá hạn. Vui lòng thanh toán các khoản quá hạn để mở lại quyền học.', paymentPath: '/student/tuition' });
    return false;
};
const enrollmentAccess = async (req, res, enrollment) => {
    if (require('../users/roles.js').isStaff(req.user.role)) return true;
    if (req.user.role !== 'student') return unpaid(res);
    if (!types.includes(enrollment.enrollmentType)) return true;
    return blocked(enrollment, await debts(req.user.id)) ? deny(res) : true;
};
const classAccess = async (req, res, cls) => {
    if (require('../users/roles.js').isStaff(req.user.role)) return true;
    if (req.user.role !== 'student') return unpaid(res);
    const bills = await debts(req.user.id);
    if (!bills.length) return true;
    if (bills.some(bill => id(bill.class) === id(cls))) return deny(res);
    const linked = await Enrollment.find({ student: req.user.id, classId: cls._id, enrollmentType: { $in: types } }).select('_id enrollmentType classId').lean();
    return linked.some(enrollment => blocked(enrollment, bills)) ? deny(res) : true;
};
// One bulk authorization pass for lists. Course access can still be valid via a
// separately purchased self-paced enrollment, even if a live class is overdue.
const accessible = async student => {
    const [bills, enrollments, classes] = await Promise.all([
        debts(student),
        Enrollment.find({ student, status: 'confirmed' }).select('course classId enrollmentType activatedAt').lean(),
        Class.find({ students: student }).select('course mode').lean(),
    ]);
    const classMap = new Map(classes.map(cls => [id(cls), cls]));
    const valid = enrollments.filter(enrollment => !blocked(enrollment, bills)
        && (!enrollment.enrollmentType?.startsWith('online') || enrollment.activatedAt)
        && (!enrollment.classId || classMap.has(id(enrollment.classId))));
    const allowedClasses = classes.filter(cls => !bills.some(bill => id(bill.class) === id(cls))
        && !enrollments.some(enrollment => id(enrollment.classId) === id(cls) && blocked(enrollment, bills))
        && (cls.mode !== 'online' || valid.some(enrollment => id(enrollment.classId) === id(cls))));
    return { courses: [...new Set([...valid.map(enrollment => id(enrollment.course)), ...allowedClasses.map(cls => id(cls.course))])],
        classes: allowedClasses.map(cls => id(cls)), bills,
        blockedCourses: [...new Set([...enrollments.filter(enrollment => blocked(enrollment, bills)).map(enrollment => id(enrollment.course)),
            ...classes.filter(cls => bills.some(bill => id(bill.class) === id(cls))).map(cls => id(cls.course))])],
    };
};
const courseAccess = async (req, res, course) => {
    if (require('../users/roles.js').isStaff(req.user.role)) return true;
    if (req.user.role !== 'student') return unpaid(res);
    const allowed = await accessible(req.user.id);
    if (allowed.courses.includes(id(course))) return true;
    if (allowed.blockedCourses.includes(id(course))) return deny(res);
    res.status(403).json({ message: 'Bạn chưa có quyền truy cập tài liệu của khóa học này.' });
    return false;
};
const unpaid = res => {
    res.status(403).json({ code: 'PAYMENT_REQUIRED', message: 'Vui lòng hoàn tất thanh toán khóa học hoặc học phí để sử dụng chức năng học tập.' });
    return false;
};
module.exports = { types, debts, blocked, deny, unpaid, enrollmentAccess, classAccess, accessible, courseAccess, id };
