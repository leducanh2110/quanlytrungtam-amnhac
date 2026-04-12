const Enrollment = require('../models/Enrollment');
const CourseCode = require('../models/CourseCode');
const Course = require('../models/Course');
const Class = require('../models/Class');
const User = require('../models/User');
const crypto = require('crypto');

// ĐĂNG KÝ TRỰC TIẾP (HÀM CŨ / DÙNG CHO CÁC TRƯỜNG HỢP KHÁC)
exports.enrollCourse = async (req, res) => {
    try {
        const { courseId } = req.body;
        const studentId = req.user.id; 

        const alreadyEnrolled = await Enrollment.findOne({ course: courseId, student: studentId });
        if (alreadyEnrolled) return res.status(400).json({ message: "Ông đã đăng ký khóa này rồi!" });

        const newEnrollment = new Enrollment({
            course: courseId,
            student: studentId,
            status: 'confirmed',
            enrollmentType: 'online'
        });

        await newEnrollment.save();
        res.status(201).json({ message: "Đăng ký khóa học thành công!", data: newEnrollment });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Admin xem list
exports.getEnrollments = async (req, res) => {
    try {
        const list = await Enrollment.find().populate('course', 'title').populate('student', 'name email');
        res.json(list);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ==========================================================
// TÍNH NĂNG MỚI: QUY TRÌNH HỌC ONLINE
// ==========================================================

// 1. Sinh mã sau khi thanh toán (demo) — email dùng để “gửi mã” (thực tế sẽ nối SMTP / gateway)
exports.buyOnlineCourse = async (req, res) => {
    try {
        const { courseId, email } = req.body;
        const studentId = req.user.id;

        if (!email || !String(email).trim()) {
            return res.status(400).json({ message: 'Vui lòng nhập email nhận mã khóa học.' });
        }
        const emailNorm = String(email).trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(emailNorm)) {
            return res.status(400).json({ message: 'Email không hợp lệ.' });
        }

        const course = await Course.findById(courseId);
        if (!course) return res.status(404).json({ message: 'Khóa học không tồn tại' });

        const alreadyEnrolled = await Enrollment.findOne({
            course: courseId,
            student: studentId,
            enrollmentType: 'online',
            status: 'confirmed'
        });
        if (alreadyEnrolled) {
            return res.status(400).json({ message: 'Bạn đã có quyền truy cập khóa học online này. Dùng mục nhập mã nếu bạn đăng nhập tài khoản khác.' });
        }

        const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
        const code = `ONLINE-${rawCode}`;

        const newCode = new CourseCode({
            code,
            course: courseId,
            assignedToEmail: emailNorm,
            status: 'unused',
            purchasedBy: studentId
        });

        await newCode.save();

        res.status(200).json({
            message: 'Hệ thống đã tạo mã và giả lập gửi email.',
            mockEmailData: {
                to: emailNorm,
                subject: `Mã tham gia khóa học: ${course.title}`,
                code,
                body: `Xin chào,\n\nCảm ơn bạn đã thanh toán khóa "${course.title}".\nMã tham gia online của bạn: ${code}\n\nĐăng nhập tài khoản Guitar Center → vào trang khóa học → nhập mã ở mục "Kích hoạt quyền truy cập".\n\nTrung tâm Guitar Center`
            }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// 2. Học viên nhập Code để vào lớp
exports.redeemOnlineCode = async (req, res) => {
    try {
        const { code } = req.body;
        const studentId = req.user.id;

        const courseCode = await CourseCode.findOne({ code, status: 'unused' });
        if(!courseCode) {
            return res.status(400).json({ message: 'Mã không tồn tại hoặc đã được sử dụng!' });
        }

        // Check if user already enrolled
        const alreadyEnrolled = await Enrollment.findOne({ course: courseCode.course, student: studentId });
        if(alreadyEnrolled) {
            return res.status(400).json({ message: 'Bạn đã có sẵn quyền truy cập khóa học này rồi!' });
        }

        // Update code
        courseCode.status = 'used';
        courseCode.usedBy = studentId;
        courseCode.usedAt = new Date();
        await courseCode.save();

        // Create Enrollment
        const newEnrollment = new Enrollment({
            course: courseCode.course,
            student: studentId,
            status: 'confirmed',
            enrollmentType: 'online'
        });
        await newEnrollment.save();

        res.status(200).json({ message: 'Kích hoạt khóa học Online thành công!' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ==========================================================
// TÍNH NĂNG MỚI: QUY TRÌNH HỌC OFFLINE
// ==========================================================

exports.registerOffline = async (req, res) => {
    try {
        const { courseId, type, classId, teacherId, preferredTime } = req.body;
        const studentId = req.user.id;

        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({ message: 'Khóa học không tồn tại' });
        }

        const alreadyEnrolled = await Enrollment.findOne({ course: courseId, student: studentId, enrollmentType: type });
        if (alreadyEnrolled) {
            return res.status(400).json({ message: 'Bạn đã nộp đơn đăng ký offline cho hình thức này với khóa học này rồi!' });
        }

        if (type === 'offline_class') {
            if (!classId) {
                return res.status(400).json({ message: 'Vui lòng chọn lớp học.' });
            }
            const cls = await Class.findById(classId);
            if (!cls || cls.course.toString() !== courseId) {
                return res.status(400).json({ message: 'Lớp không thuộc khóa học này hoặc không tồn tại.' });
            }
            if (cls.students.length >= cls.maxStudents) {
                return res.status(400).json({ message: 'Lớp đã đủ chỗ, vui lòng chọn lớp khác hoặc học 1 kèm 1.' });
            }
        }

        if (type === 'offline_1v1') {
            if (!teacherId) {
                return res.status(400).json({ message: 'Vui lòng chọn giảng viên.' });
            }
            const teacher = await User.findById(teacherId);
            if (!teacher || !['teacher', 'admin'].includes(teacher.role)) {
                return res.status(400).json({ message: 'Giảng viên không hợp lệ.' });
            }
            if (!preferredTime || !String(preferredTime).trim()) {
                return res.status(400).json({ message: 'Vui lòng chọn hoặc mô tả thời gian học.' });
            }
        }

        const newEnrollment = new Enrollment({
            course: courseId,
            student: studentId,
            status: 'pending',
            enrollmentType: type,
            classId: type === 'offline_class' ? classId : null,
            teacherId: type === 'offline_1v1' ? teacherId : null,
            preferredTime: type === 'offline_1v1' ? String(preferredTime).trim() : ''
        });

        await newEnrollment.save();

        res.status(201).json({ message: 'Yêu cầu đăng ký offline đã được gửi, trung tâm sẽ sớm liên hệ xác nhận!' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};