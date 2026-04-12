const Class = require('../models/Class');
const User = require('../models/User');

// ================================================================
// ADMIN — Quản lý lớp học
// ================================================================

// POST /api/classes — Tạo lớp học mới
exports.createClass = async (req, res) => {
    try {
        const { name, course, teacher, schedule, maxStudents, note } = req.body;

        // Kiểm tra bắt buộc
        if (!name || !course) {
            return res.status(400).json({ message: 'Vui lòng nhập tên lớp và khóa học!' });
        }

        const newClass = new Class({
            name,
            course,
            teacher: teacher || null,
            schedule: schedule || [],
            maxStudents: maxStudents || 10,
            note: note || '',
        });

        await newClass.save();

        // Populate để trả về dữ liệu đầy đủ
        const populated = await Class.findById(newClass._id)
            .populate('course', 'title price')
            .populate('teacher', 'name email');

        res.status(201).json({
            message: 'Tạo lớp học thành công!',
            class: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// GET /api/classes — Lấy tất cả lớp học (admin xem toàn bộ)
// Hỗ trợ lọc: ?status=active hoặc ?course=<courseId>
exports.getAllClasses = async (req, res) => {
    try {
        const { status, course } = req.query;

        let filter = {};
        if (status) filter.status = status;
        if (course) filter.course = course;

        const classes = await Class.find(filter)
            .populate('course', 'title price duration')
            .populate('teacher', 'name email phoneNumber')
            .populate('students', 'name email')
            .sort({ createdAt: -1 });

        res.json({
            total: classes.length,
            classes,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// GET /api/classes/:id — Xem chi tiết một lớp học
exports.getClassById = async (req, res) => {
    try {
        const foundClass = await Class.findById(req.params.id)
            .populate('course', 'title price duration description')
            .populate('teacher', 'name email phoneNumber')
            .populate('students', 'name email phoneNumber');

        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        res.json(foundClass);
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// PUT /api/classes/:id — Cập nhật thông tin lớp
exports.updateClass = async (req, res) => {
    try {
        const { name, course, teacher, schedule, maxStudents, status, note } = req.body;

        const updatedClass = await Class.findByIdAndUpdate(
            req.params.id,
            { name, course, teacher, schedule, maxStudents, status, note },
            { new: true, runValidators: true }
        )
            .populate('course', 'title price')
            .populate('teacher', 'name email');

        if (!updatedClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        res.json({
            message: 'Cập nhật lớp học thành công!',
            class: updatedClass,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// DELETE /api/classes/:id — Xóa lớp học
exports.deleteClass = async (req, res) => {
    try {
        const foundClass = await Class.findByIdAndDelete(req.params.id);

        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        res.json({ message: 'Xóa lớp học thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// POST /api/classes/:id/add-student — Admin thêm học viên vào lớp
exports.addStudentToClass = async (req, res) => {
    try {
        const { studentId } = req.body;

        if (!studentId) {
            return res.status(400).json({ message: 'Vui lòng cung cấp studentId!' });
        }

        // Kiểm tra học viên có tồn tại không
        const student = await User.findById(studentId);
        if (!student) {
            return res.status(404).json({ message: 'Không tìm thấy học viên!' });
        }

        const foundClass = await Class.findById(req.params.id);
        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        // Kiểm tra lớp đã đầy chưa
        if (foundClass.students.length >= foundClass.maxStudents) {
            return res.status(400).json({
                message: `Lớp đã đầy! Sĩ số tối đa: ${foundClass.maxStudents}`,
            });
        }

        // Kiểm tra học viên đã ở trong lớp chưa
        if (foundClass.students.includes(studentId)) {
            return res.status(400).json({ message: 'Học viên đã có trong lớp này rồi!' });
        }

        // Thêm vào danh sách
        foundClass.students.push(studentId);
        await foundClass.save();

        // Trả về dữ liệu đầy đủ sau khi thêm
        const updated = await Class.findById(req.params.id)
            .populate('course', 'title')
            .populate('teacher', 'name email')
            .populate('students', 'name email');

        res.json({
            message: `Đã thêm học viên "${student.name}" vào lớp thành công!`,
            class: updated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// DELETE /api/classes/:id/remove-student — Admin xóa học viên khỏi lớp
exports.removeStudentFromClass = async (req, res) => {
    try {
        const { studentId } = req.body;

        const foundClass = await Class.findById(req.params.id);
        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        // Kiểm tra học viên có trong lớp không
        if (!foundClass.students.includes(studentId)) {
            return res.status(400).json({ message: 'Học viên này không có trong lớp!' });
        }

        // Xóa học viên khỏi mảng students
        foundClass.students = foundClass.students.filter(
            (id) => id.toString() !== studentId
        );
        await foundClass.save();

        res.json({ message: 'Đã xóa học viên khỏi lớp thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// HỌC VIÊN — Xem lớp của mình
// ================================================================

// GET /api/classes/my — Học viên xem các lớp mình đang học
exports.getMyClasses = async (req, res) => {
    try {
        // Tìm các lớp mà mảng students có chứa id của người đang đăng nhập
        const classes = await Class.find({ students: req.user.id })
            .populate('course', 'title price description')
            .populate('teacher', 'name email phoneNumber')
            .sort({ createdAt: -1 });

        res.json({
            total: classes.length,
            classes,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// GIẢNG VIÊN — Xem lớp mình dạy
// ================================================================

// GET /api/classes/teaching — Giảng viên xem các lớp mình phụ trách
exports.getTeacherClasses = async (req, res) => {
    try {
        // Tìm các lớp mà teacher = id người đang đăng nhập
        const classes = await Class.find({ teacher: req.user.id })
            .populate('course', 'title price')
            .populate('students', 'name email phoneNumber')
            .sort({ createdAt: -1 });

        res.json({
            total: classes.length,
            classes,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ==================== PUBLIC ====================

// GET /api/classes/by-course/:courseId — Lấy danh sách lớp theo khóa học (public)
exports.getClassesByCourse = async (req, res) => {
    try {
        const classes = await Class.find({ 
            course: req.params.courseId,
            status: { $in: ['active', 'upcoming'] } // Chỉ lấy lớp đang hoạt động/sắp mở
        })
        .populate('teacher', 'name email')
        .populate('course', 'title')
        .populate('students', 'name');

        res.json({ total: classes.length, classes });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};