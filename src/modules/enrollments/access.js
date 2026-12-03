const Enrollment = require('./model.js');
const { isStaff } = require('../users/roles.js');

const confirmed = student => ({ student, enrollmentType: 'online_self_paced', status: 'confirmed' });
const unpaid = res => {
    res.status(403).json({ code: 'PAYMENT_REQUIRED', message: 'Vui lòng thanh toán và kích hoạt khóa học để xem tài liệu.' });
    return false;
};
const accessible = async student => ({ courses: (await Enrollment.distinct('course', { ...confirmed(student), activatedAt: { $ne: null } })).map(String) });

const courseAccess = async (req, res, course) => {
    if (isStaff(req.user.role)) return true;
    if (req.user.role !== 'student') return unpaid(res);
    if (await Enrollment.exists({ ...confirmed(req.user.id), course, activatedAt: { $ne: null } })) return true;
    res.status(403).json({ message: 'Bạn chưa có quyền truy cập tài liệu của khóa học này.' });
    return false;
};

async function get(student) {
    const hasSelfPaced = !!await Enrollment.exists(confirmed(student));
    return { hasEnrollment: hasSelfPaced, canUseLearning: hasSelfPaced, hasSelfPaced };
}

module.exports = { get, accessible, courseAccess, unpaid };
