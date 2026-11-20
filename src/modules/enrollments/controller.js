const Enrollment = require('./model.js');
const Course = require('../courses/model.js');
const Class = require('../classes/model.js');
const User = require('../users/model.js');

// ĐĂNG KÝ TRỰC TIẾP (HÀM CŨ / DÙNG CHO CÁC TRƯỜNG HỢP KHÁC)
exports.enrollCourse = (req, res) => {
    return res.status(410).json({ message: 'Vui lòng gửi yêu cầu đăng ký để Admin xét duyệt.' });
};

// Admin xem list
exports.getEnrollments = async (req, res) => {
    try {
        const list = await Enrollment.find()
            .populate('course', 'title')
            .populate('student', 'name email')
            .populate('classId', 'name schedule')
            .populate('teacherId', 'name')
            .sort({ createdAt: -1 });
        res.json(list);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// Học viên xem danh sách đăng ký của mình
exports.getMyEnrollments = async (req, res) => {
    try {
        const enrollments = await Enrollment.find({ student: req.user.id })
            .populate('course', 'title price duration thumbnail')
            .populate('classId', 'name schedule teacher')
            .populate('teacherId', 'name')
            .sort({ createdAt: -1 });

        res.status(200).json(enrollments);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// ==========================================================
// TÍNH NĂNG MỚI: QUY TRÌNH ĐĂNG KÝ VÀ DUYỆT CÓ MINH CHỨNG
// ==========================================================

// 1. Học viên gửi yêu cầu đăng ký (Online/Offline) kèm minh chứng
exports.requestEnrollment = async (req, res) => {
    try {
        const { courseId, type, classId, teacherId, preferredTime } = req.body;
        const studentId = req.user.id;
        if (req.user.role !== 'student') {
            return res.status(403).json({ message: 'Chỉ học viên được đăng ký khóa học.' });
        }
        if (!['online', 'offline_class', 'offline_1v1'].includes(type)) {
            return res.status(400).json({ message: 'Hình thức học không hợp lệ.' });
        }

        const course = await Course.findById(courseId);
        if (!course) {
            return res.status(404).json({ message: 'Khóa học không tồn tại' });
        }

        // Chỉ chặn nếu có enrollment đang pending hoặc đã confirmed
        // Cho phép đăng ký lại nếu trước đó bị cancelled (từ chối)
        const alreadyEnrolled = await Enrollment.findOne({
            course: courseId,
            student: studentId,
            enrollmentType: type,
            status: { $in: ['pending', 'confirmed'] }
        });
        if (alreadyEnrolled) {
            return res.status(400).json({ message: 'Bạn đã đăng ký hình thức này với khóa học này rồi! Vui lòng chờ duyệt hoặc kiểm tra lại.' });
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

        // Xử lý file minh chứng (nếu có upload)
        // Lưu ý: với khóa miễn phí có thể không cần minh chứng, phụ thuộc logic front-end
        let paymentProofUrl = null;
        if (req.file) {
            // Giả sử dùng multer lưu file tại /uploads
            paymentProofUrl = `/uploads/${req.file.filename}`;
        }

        const newEnrollment = new Enrollment({
            course: courseId,
            student: studentId,
            status: 'pending',
            enrollmentType: type,
            classId: type === 'offline_class' ? classId : null,
            teacherId: type === 'offline_1v1' ? teacherId : null,
            preferredTime: type === 'offline_1v1' ? String(preferredTime).trim() : '',
            paymentProof: paymentProofUrl
        });

        await newEnrollment.save();

        res.status(201).json({ message: 'Yêu cầu đăng ký đã được gửi. Vui lòng chờ Admin duyệt!' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// 2. Admin duyệt đăng ký
exports.approveEnrollment = async (req, res) => {
    try {
        const { id } = req.params;
        const enrollment = await Enrollment.findById(id);

        if (!enrollment) {
            return res.status(404).json({ message: 'Không tìm thấy yêu cầu đăng ký' });
        }

        if (enrollment.status !== 'pending') {
            return res.status(400).json({ message: 'Chỉ có thể duyệt yêu cầu đang chờ xử lý.' });
        }
        if (enrollment.enrollmentType.startsWith('online')) {
            return res.status(400).json({ message: 'Khóa online được xác nhận tự động qua thanh toán QR.' });
        }

        // Nếu là lớp offline, tự động thêm học viên vào lớp
        if (enrollment.enrollmentType === 'offline_class' && enrollment.classId) {
            const cls = await Class.findById(enrollment.classId);
            if (!cls || cls.course.toString() !== enrollment.course.toString()) {
                return res.status(400).json({ message: 'Lớp học không còn hợp lệ.' });
            }
            if (cls.status === 'finished') {
                return res.status(400).json({ message: 'Lớp học đã kết thúc.' });
            }
            if (cls) {
                // Kiểm tra xem đã có trong class chưa
                if (!cls.students.some(id => id.toString() === enrollment.student.toString())) {
                    const added = await Class.updateOne(
                        { _id: cls._id, students: { $ne: enrollment.student },
                          $expr: { $lt: [{ $size: '$students' }, '$maxStudents'] } },
                        { $addToSet: { students: enrollment.student } }
                    );
                    if (!added.modifiedCount) {
                        return res.status(400).json({ message: 'Lớp đã đủ chỗ, không thể duyệt đăng ký.' });
                    }

                }
            }
        }

        enrollment.status = 'confirmed';
        enrollment.rejectionReason = ''; // Xóa lý do từ chối nếu có chuyển từ cancelled sang
        await enrollment.save();

        res.status(200).json({ message: 'Đã duyệt yêu cầu đăng ký!' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// 3. Admin từ chối đăng ký
exports.rejectEnrollment = async (req, res) => {
    try {
        const { id } = req.params;
        const { reason } = req.body;
        const enrollment = await Enrollment.findById(id);

        if (!enrollment) {
            return res.status(404).json({ message: 'Không tìm thấy yêu cầu đăng ký' });
        }

        if (enrollment.status === 'cancelled') {
            return res.status(400).json({ message: 'Yêu cầu này đã bị từ chối trước đó' });
        }
        if (enrollment.enrollmentType.startsWith('online')) {
            return res.status(400).json({ message: 'Không thể thay đổi thanh toán online bằng thao tác duyệt cũ.' });
        }

        // Nếu từ chối 1 class đã confirmed trước đó, logic có thể phức tạp hơn (xóa khỏi class.students)
        if (enrollment.status === 'confirmed' && enrollment.enrollmentType === 'offline_class' && enrollment.classId) {
             const cls = await Class.findById(enrollment.classId);
             if (cls) {
                 cls.students = cls.students.filter(studentId => studentId.toString() !== enrollment.student.toString());
                 await cls.save();
             }
        }

        enrollment.status = 'cancelled';
        enrollment.rejectionReason = reason || 'Không có lý do cụ thể';
        await enrollment.save();

        res.status(200).json({ message: 'Đã từ chối yêu cầu đăng ký!' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};
