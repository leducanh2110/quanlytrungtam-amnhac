const mongoose = require('mongoose');
const Class = require('./model.js');
const User = require('../users/model.js');
const Enrollment = require('../enrollments/model.js');
const Tuition = require('../tuition/legacy.model.js');
const Attendance = require('./attendance.model.js');
const Assignment = require('../assignments/model.js');
const Submission = require('../assignments/submission.model.js');

// ================================================================
// ADMIN — Quản lý lớp học
// ================================================================

// POST /api/classes — Tạo lớp học mới
exports.createClass = async (req, res, next) => {
    try {
        const { name, course, teacher, schedule, maxStudents, note, mode, meetingUrl } = req.body;

        // Kiểm tra bắt buộc
        if (!name || !course) {
            return res.status(400).json({ message: 'Vui lòng nhập tên lớp và khóa học!' });
        }

        if (!mongoose.isObjectIdOrHexString(course) || !await require('../courses/model.js').exists({ _id: course })) return res.status(400).json({ message: 'Không tìm thấy khóa học.' });
        if (teacher) await require('../users/teacher-directory.js').selection(teacher);
        if (maxStudents !== undefined && (!Number.isSafeInteger(Number(maxStudents)) || Number(maxStudents) < 1)) return res.status(400).json({ message: 'Sĩ số không hợp lệ.' });
        const newClass = new Class({
            name,
            course,
            teacher: teacher || null,
            schedule: schedule || [],
            maxStudents: maxStudents || 10,
            note: note || '',
            mode: mode || 'offline',
            meetingUrl: meetingUrl || '',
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
        next(error);
    }
};

// GET /api/classes — Lấy tất cả lớp học (admin xem toàn bộ)
// Hỗ trợ lọc: ?status=active hoặc ?course=<courseId>
exports.getAllClasses = async (req, res, next) => {
    try {
        const pagination = require('../../shared/utils/pagination.js'), paging = pagination.parse(req.query);
        const { status, course } = req.query;

        let filter = {};
        if (status) filter.status = status;
        if (course) filter.course = course;
        if (req.query.search) {
            const pattern = { $regex: require('../../shared/utils/search.js')(req.query.search), $options: 'i' };
            const [courses, teachers] = await Promise.all([
                require('../courses/model.js').find({ title: pattern }).select('_id').lean(),
                User.find({ role: 'teacher', name: pattern }).select('_id').lean(),
            ]);
            filter.$or = [{ name: pattern }, { course: { $in: courses.map(item => item._id) } }, { teacher: { $in: teachers.map(item => item._id) } }];
        }

        const query = Class.find(filter)
            .select('+meetingUrl')
            .populate('course', 'title price duration')
            .populate('teacher', 'name email phoneNumber')
            .populate('students', 'name email')
            .sort({ createdAt: -1, _id: -1 });
        const [classes, count] = await Promise.all([pagination.apply(query, paging).lean(), paging ? Class.countDocuments(filter) : null]);

        res.json({
            total: count ?? classes.length,
            classes, ...pagination.info(paging, count),
        });
    } catch (error) {
        next(error);
    }
};

// GET /api/classes/:id — Xem chi tiết một lớp học
exports.getClassById = async (req, res, next) => {
    try {
        if (!await require('./access.js')(req, res, req.params.id)) return;
        const foundClass = await Class.findById(req.params.id)
            .populate('course', 'title price duration description')
            .populate('teacher', 'name email phoneNumber')
            .populate('students', 'name email phoneNumber');

        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        if (require('../users/roles.js').isCustomer(req.user.role)) {
            const cls = foundClass.toObject ? foundClass.toObject() : foundClass;
            return res.json({ _id: cls._id, name: cls.name, mode: cls.mode, course: cls.course,
                teacher: cls.teacher ? { _id: cls.teacher._id, name: cls.teacher.name } : null,
                schedule: cls.schedule, maxStudents: cls.maxStudents, status: cls.status,
                studentCount: cls.students?.length || 0 });
        }
        res.json(foundClass);
    } catch (error) {
        next(error);
    }
};

// PUT /api/classes/:id — Cập nhật thông tin lớp
exports.updateClass = async (req, res, next) => {
    try {
        const previous = await Class.findById(req.params.id);
        if (!previous) return res.status(404).json({ message: 'Không tìm thấy lớp học.' });
        const fields = ['name', 'course', 'teacher', 'schedule', 'maxStudents', 'status', 'note', 'mode', 'meetingUrl'];
        const data = Object.fromEntries(fields.filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
        if (!Object.keys(data).length) return res.status(400).json({ message: 'Vui lòng nhập thông tin cần cập nhật.' });
        if (data.teacher) await require('../users/teacher-directory.js').selection(data.teacher);
        if (data.teacher === '') data.teacher = null;
        if (data.course !== undefined) {
            if (!mongoose.isObjectIdOrHexString(data.course) || !await require('../courses/model.js').exists({ _id: data.course })) return res.status(400).json({ message: 'Không tìm thấy khóa học.' });
            if (String(data.course) !== String(previous.course) && previous.students.length) return res.status(409).json({ message: 'Không thể đổi khóa học của lớp đã có học viên.' });
        }
        if (data.maxStudents !== undefined && (!Number.isSafeInteger(Number(data.maxStudents)) || Number(data.maxStudents) < Math.max(1, previous.students.length))) return res.status(400).json({ message: 'Sĩ số không thể nhỏ hơn số học viên hiện tại.' });
        const updated = await Class.findOneAndUpdate({ _id: req.params.id,
            ...(data.maxStudents !== undefined ? { $expr: { $lte: [{ $size: '$students' }, Number(data.maxStudents)] } } : {}),
        }, { $set: data }, { new: true, runValidators: true }).populate('course', 'title price').populate('teacher', 'name email');
        if (!updated) return res.status(409).json({ message: 'Lớp vừa thay đổi. Vui lòng tải lại.' });
        res.json({ message: 'Đã cập nhật lớp học.', class: updated });
    } catch (error) { next(error); }
};

// DELETE /api/classes/:id — Xóa lớp học
exports.deleteClass = async (req, res, next) => {
    try {
        const foundClass = await Class.findById(req.params.id);

        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        // Cleanup dữ liệu liên quan trước khi xóa lớp
        const classId = req.params.id;
        if (await require('../tuition/model.js').exists({ class: classId })) {
            return res.status(400).json({ message: 'Lớp đã có học phí theo tháng. Giữ lớp để bảo toàn lịch sử công nợ/thanh toán.' });
        }
        const onlineEnrollment = await Enrollment.exists({ classId, status: { $ne: 'cancelled' },
            enrollmentType: { $in: ['online_1v1', 'online_group'] } });
        if (onlineEnrollment) {
            return res.status(400).json({ message: 'Lớp đang có đăng ký online. Không thể xóa lớp và quyền truy cập của học viên.' });
        }
        await Enrollment.deleteMany({ classId: classId });
        await Tuition.deleteMany({ class: classId });
        await Attendance.deleteMany({ class: classId });
        const assignments = await Assignment.find({ class: classId }).select('_id');
        await Submission.deleteMany({ assignment: { $in: assignments.map(a => a._id) } });
        await Assignment.deleteMany({ class: classId });

        await Class.findByIdAndDelete(classId);

        res.json({ message: 'Xóa lớp học thành công!' });
    } catch (error) {
        next(error);
    }
};

// POST /api/classes/:id/add-student — Admin thêm học viên vào lớp
exports.addStudentToClass = async (req, res, next) => {
    try {
        const { studentId } = req.body;

        if (!studentId) {
            return res.status(400).json({ message: 'Vui lòng cung cấp studentId!' });
        }

        // Kiểm tra học viên có tồn tại không
        const student = await User.findById(studentId);
        if (!student || !require('../users/roles.js').isCustomer(student.role)) {
            return res.status(400).json({ message: 'Vui lòng chọn tài khoản học viên hợp lệ.' });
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

        // Kiểm tra học viên đã ở trong lớp chưa (dùng .some + toString để so sánh đúng ObjectId)
        const alreadyInClass = foundClass.students.some(
            (id) => id.toString() === studentId.toString()
        );
        if (alreadyInClass) {
            return res.status(400).json({ message: 'Học viên đã có trong lớp này rồi!' });
        }

        // Thêm vào danh sách
        const added = await Class.findOneAndUpdate({ _id: req.params.id, status: { $ne: 'finished' }, students: { $ne: studentId },
            $expr: { $lt: [{ $size: '$students' }, '$maxStudents'] } }, { $addToSet: { students: studentId } }, { new: true });
        if (!added) return res.status(409).json({ message: 'Lớp đã đầy hoặc vừa thay đổi. Vui lòng tải lại.' });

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
        next(error);
    }
};

// DELETE /api/classes/:id/remove-student — Admin xóa học viên khỏi lớp
exports.removeStudentFromClass = async (req, res, next) => {
    try {
        const { studentId } = req.body;

        const foundClass = await Class.findById(req.params.id);
        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        // Kiểm tra học viên có trong lớp không (dùng .some + toString để so sánh đúng ObjectId)
        const isInClass = foundClass.students.some(
            (id) => id.toString() === studentId.toString()
        );
        if (!isInClass) {
            return res.status(400).json({ message: 'Học viên này không có trong lớp!' });
        }

        // Xóa học viên khỏi mảng students
        foundClass.students = foundClass.students.filter(
            (id) => id.toString() !== studentId
        );
        await foundClass.save();

        res.json({ message: 'Đã xóa học viên khỏi lớp thành công!' });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// HỌC VIÊN — Xem lớp của mình
// ================================================================

// GET /api/classes/my — Học viên xem các lớp mình đang học
exports.getMyClasses = async (req, res, next) => {
    try {
        const fees = require('../tuition/access.js');
        const liveTypes = require('../enrollments/access.js').liveTypes;
        const [enrollments, classes, bills] = await Promise.all([
            Enrollment.find({ student: req.user.id, enrollmentType: { $in: liveTypes }, status: { $in: ['pending', 'confirmed'] } })
                .populate('course', 'title').populate('teacherId', 'name').populate('classId', 'name').lean(),
            Class.find({ students: req.user.id }).select('+meetingUrl').populate('course', 'title')
                .populate('teacher', 'name email phoneNumber').sort({ createdAt: -1 }).lean(),
            fees.debts(req.user.id),
        ]);
        const classIds = new Set(classes.map(item => fees.id(item)));
        const safeClasses = classes.map(cls => {
            const linked = enrollments.filter(item => fees.id(item.classId) === fees.id(cls));
            const tuitionBlocked = bills.some(bill => fees.id(bill.class) === fees.id(cls)) || linked.some(item => fees.blocked(item, bills));
            const activationRequired = cls.mode === 'online' && !linked.some(item => item.status === 'confirmed' && item.activatedAt);
            return { _id: cls._id, name: cls.name, course: cls.course, teacher: cls.teacher, mode: cls.mode || 'offline',
                schedule: cls.schedule, status: cls.status, enrollmentType: linked[0]?.enrollmentType || (cls.mode === 'online' ? 'online_group' : 'offline_class'),
                tuitionBlocked, activationRequired, canAccessLearning: !tuitionBlocked && !activationRequired,
                ...(cls.mode === 'online' && !tuitionBlocked && !activationRequired && cls.status !== 'finished' ? { meetingUrl: cls.meetingUrl } : {}),
            };
        });
        const pendingEnrollments = enrollments.filter(item => !classIds.has(fees.id(item.classId))).map(item => ({
            _id: item._id, course: item.course, teacher: item.teacherId, className: item.classId?.name,
            enrollmentType: item.enrollmentType, status: item.status, preferredTime: item.preferredTime,
        }));
        res.set('Cache-Control', 'private, no-store');
        res.json({ total: safeClasses.length, classes: safeClasses, pendingEnrollments });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// GIẢNG VIÊN — Xem lớp mình dạy
// ================================================================

// GET /api/classes/teaching — Giảng viên xem các lớp mình phụ trách
exports.getTeacherClasses = async (req, res, next) => {
    try {
        // Tìm các lớp mà teacher = id người đang đăng nhập
        const classes = await Class.find({ teacher: req.user.id })
            .select('+meetingUrl')
            .populate('course', 'title price')
            .populate('students', 'name email phoneNumber')
            .sort({ createdAt: -1 });

        res.json({
            total: classes.length,
            classes,
        });
    } catch (error) {
        next(error);
    }
};

// ==================== PUBLIC ====================

// GET /api/classes/by-course/:courseId — Lấy danh sách lớp theo khóa học (public)
exports.getClassesByCourse = async (req, res, next) => {
    try {
        const classes = await Class.find({ 
            course: req.params.courseId,
            mode: { $ne: 'online' },
            status: { $in: ['active', 'upcoming'] } // Chỉ lấy lớp đang hoạt động/sắp mở
        })
        .select('name mode schedule status course teacher maxStudents students')
        .populate('teacher', 'name')
        .populate('course', 'title')
        .lean();

        res.json({ total: classes.length, classes: classes.map(item => ({
            _id: item._id, name: item.name, mode: item.mode, schedule: item.schedule, status: item.status,
            course: item.course ? { _id: item.course._id, title: item.course.title } : null,
            teacher: item.teacher ? { _id: item.teacher._id, name: item.teacher.name } : null,
            maxStudents: item.maxStudents, studentCount: item.students.length,
            remainingSeats: Math.max(0, item.maxStudents - item.students.length),
        })) });
    } catch (error) {
        next(error);
    }
};
