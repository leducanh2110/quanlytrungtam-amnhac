const requireClassAccess = require('../classes/access.js');
const Submission = require('./submission.model.js');
const Assignment = require('./model.js');

// ================================================================
// HỌC VIÊN NỘP BÀI
// POST /api/submissions
// Quyền: student (đã login)
// ================================================================
exports.submitAssignment = async (req, res) => {
    try {
        const { assignment: assignmentId, content, attachmentLinks } = req.body;

        if (!assignmentId) {
            return res.status(400).json({ message: 'Vui lòng cung cấp mã bài tập!' });
        }

        // Kiểm tra bài tập tồn tại
        const assignment = await Assignment.findById(assignmentId).populate('class');
        if (!assignment) {
            return res.status(404).json({ message: 'Không tìm thấy bài tập!' });
        }

        // Kiểm tra bài tập còn mở không
        if (!assignment.class) return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        if (assignment.class.mode === 'online' && !await requireClassAccess(req, res, assignment.class._id)) return;
        if (assignment.status === 'closed') {
            return res.status(400).json({ message: 'Bài tập đã đóng, không thể nộp!' });
        }

        // Kiểm tra học viên có trong lớp không
        const isInClass = assignment.class.students.some(
            (studentId) => studentId.toString() === req.user.id
        );
        if (!isInClass) {
            return res.status(403).json({ message: 'Bạn không thuộc lớp này!' });
        }
        if (assignment.class.mode !== 'online' && !await require('../tuition/access.js').classAccess(req, res, assignment.class)) return;

        // Kiểm tra đã nộp chưa (mỗi HV chỉ nộp 1 lần/bài tập)
        const existingSubmission = await Submission.findOne({
            assignment: assignmentId,
            student: req.user.id,
        });
        if (existingSubmission) {
            return res.status(400).json({
                message: 'Bạn đã nộp bài này rồi! Hãy dùng API sửa bài nộp nếu muốn cập nhật.',
            });
        }

        // Kiểm tra có nộp trễ không
        const isLate = new Date() > new Date(assignment.dueDate);

        const newSubmission = new Submission({
            assignment: assignmentId,
            student: req.user.id,
            content: content || '',
            attachmentLinks: attachmentLinks || [],
            submittedAt: new Date(),
            status: isLate ? 'late' : 'submitted',
        });

        await newSubmission.save();

        const populated = await Submission.findById(newSubmission._id)
            .populate('assignment', 'title dueDate')
            .populate('student', 'name email');

        res.status(201).json({
            message: isLate
                ? 'Nộp bài thành công (NỘP TRỄ)!'
                : 'Nộp bài thành công!',
            submission: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XEM BÀI NỘP THEO BÀI TẬP (cho GV/Admin)
// GET /api/submissions/assignment/:assignmentId
// Quyền: admin, teacher
// ================================================================
exports.getSubmissionsByAssignment = async (req, res) => {
    try {
        const assignment = await Assignment.findById(req.params.assignmentId);
        if (!assignment) return res.status(404).json({ message: 'Không tìm thấy bài tập!' });
        if (!await requireClassAccess(req, res, assignment.class, true)) return;
        const submissions = await Submission.find({ assignment: req.params.assignmentId })
            .populate('student', 'name email phoneNumber')
            .populate('assignment', 'title dueDate class')
            .sort({ submittedAt: -1 });

        res.json({
            total: submissions.length,
            submissions,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// HỌC VIÊN XEM BÀI NỘP CỦA MÌNH
// GET /api/submissions/my
// Quyền: student (đã login)
// ================================================================
exports.getMySubmissions = async (req, res) => {
    try {
        const submissions = await Submission.find({ student: req.user.id })
            .populate({
                path: 'assignment',
                select: 'title dueDate class status',
                populate: { path: 'class', select: 'name' },
            })
            .sort({ submittedAt: -1 });

        res.json({
            total: submissions.length,
            submissions,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// CHẤM ĐIỂM BÀI NỘP
// PUT /api/submissions/:id/grade
// Quyền: admin, teacher
// ================================================================
exports.gradeSubmission = async (req, res) => {
    try {
        const { grade, feedback } = req.body;

        if (grade === undefined || grade === null) {
            return res.status(400).json({ message: 'Vui lòng nhập điểm!' });
        }

        if (grade < 0 || grade > 10) {
            return res.status(400).json({ message: 'Điểm phải từ 0 đến 10!' });
        }

        const submission = await Submission.findById(req.params.id);
        if (!submission) {
            return res.status(404).json({ message: 'Không tìm thấy bài nộp!' });
        }

        // Nếu là teacher, kiểm tra có phải GV giao bài tập đó không
        if (req.user.role === 'teacher') {
            const assignment = await Assignment.findById(submission.assignment);
            if (!assignment || assignment.createdBy.toString() !== req.user.id) {
                return res.status(403).json({ message: 'Bạn không có quyền chấm bài nộp này!' });
            }
        }

        submission.grade = grade;
        submission.feedback = feedback || '';
        submission.status = 'graded';
        await submission.save();

        const populated = await Submission.findById(submission._id)
            .populate('student', 'name email')
            .populate('assignment', 'title dueDate');

        res.json({
            message: 'Chấm điểm thành công!',
            submission: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// HỌC VIÊN SỬA BÀI NỘP (trước khi bị chấm điểm)
// PUT /api/submissions/:id
// Quyền: student (chủ bài nộp)
// ================================================================
exports.updateSubmission = async (req, res) => {
    try {
        const { content, attachmentLinks } = req.body;

        const submission = await Submission.findById(req.params.id);
        if (!submission) {
            return res.status(404).json({ message: 'Không tìm thấy bài nộp!' });
        }

        // Chỉ chủ bài nộp mới được sửa
        if (submission.student.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Bạn không có quyền sửa bài nộp này!' });
        }

        // Không sửa được nếu đã chấm điểm
        if (submission.status === 'graded') {
            return res.status(400).json({
                message: 'Bài nộp đã được chấm điểm, không thể sửa!',
            });
        }

        // Kiểm tra lại hạn nộp
        const assignment = await Assignment.findById(submission.assignment);
        if (!assignment) {
            return res.status(404).json({ message: 'Không tìm thấy bài tập!' });
        }
        if (assignment.status === 'closed') {
            return res.status(400).json({ message: 'Bài tập đã đóng, không thể sửa bài nộp!' });
        }
        if (!await requireClassAccess(req, res, assignment.class)) return;
        const isLate = new Date() > new Date(assignment.dueDate);

        if (content !== undefined) submission.content = content;
        if (attachmentLinks !== undefined) submission.attachmentLinks = attachmentLinks;
        submission.submittedAt = new Date();
        submission.status = isLate ? 'late' : 'submitted';

        await submission.save();

        const populated = await Submission.findById(submission._id)
            .populate('student', 'name email')
            .populate('assignment', 'title dueDate');

        res.json({
            message: 'Cập nhật bài nộp thành công!',
            submission: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};
