const Enrollment = require('../models/Enrollment');

exports.enrollCourse = async (req, res) => {
    try {
        const { courseId } = req.body;
        const studentId = req.user.id; // Lấy từ Token sau khi qua Middleware protect

        // Kiểm tra xem đã đăng ký khóa này chưa
        const alreadyEnrolled = await Enrollment.findOne({ course: courseId, student: studentId });
        if (alreadyEnrolled) return res.status(400).json({ message: "Ông đã đăng ký khóa này rồi!" });

        const newEnrollment = new Enrollment({
            course: courseId,
            student: studentId
        });

        await newEnrollment.save();
        res.status(201).json({ message: "Đăng ký khóa học thành công!", data: newEnrollment });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Admin xem danh sách tất cả người đăng ký
exports.getEnrollments = async (req, res) => {
    try {
        const list = await Enrollment.find().populate('course', 'title').populate('student', 'name email');
        res.json(list);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};