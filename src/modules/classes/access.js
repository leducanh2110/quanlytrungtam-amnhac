const Class = require('./model.js');
const Enrollment = require('../enrollments/model.js');

// Return null after sending an error, otherwise the authorized class.
const requireClassAccess = async (req, res, classId, staffOnly = false) => {
    const cls = await Class.findById(classId);
    if (!cls) {
        res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        return null;
    }
    const id = req.user.id.toString();
    const allowed = req.user.role === 'admin'
        || (req.user.role === 'teacher' && cls.teacher?.toString() === id)
        || (!staffOnly && req.user.role === 'student'
            && cls.students.some(student => student.toString() === id));
    if (!allowed) {
        res.status(403).json({ message: 'Bạn không có quyền truy cập lớp này!' });
        return null;
    }
    if (req.user.role === 'student' && cls.mode === 'online') {
        const active = await Enrollment.exists({ student: id, classId: cls._id,
            status: 'confirmed', activatedAt: { $ne: null } });
        if (!active) {
            res.status(403).json({ message: 'Vui lòng thanh toán và kích hoạt mã khóa học online.' });
            return null;
        }
    }
    if (!await require('../tuition/access.js').classAccess(req, res, cls)) return null;
    return cls;
};

module.exports = requireClassAccess;
