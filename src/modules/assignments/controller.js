const requireClassAccess = require('../classes/access.js');
const Assignment = require('./model.js');
const Class = require('../classes/model.js');

// ================================================================
// TẠO BÀI TẬP
// POST /api/assignments
// Quyền: admin, teacher
// ================================================================
exports.createAssignment = async (req, res) => {
    try {
        const { class: classId, title, description, dueDate, attachmentLinks } = req.body;

        if (!classId || !title || !dueDate) {
            return res.status(400).json({
                message: 'Vui lòng nhập đầy đủ: lớp học, tên bài tập và hạn nộp!',
            });
        }

        // Kiểm tra lớp học tồn tại
        const foundClass = await Class.findById(classId);
        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        // Nếu là teacher, kiểm tra có phải GV của lớp không
        if (req.user.role === 'teacher') {
            if (!foundClass.teacher || foundClass.teacher.toString() !== req.user.id.toString()) {
                return res.status(403).json({
                    message: 'Bạn không phải giảng viên của lớp này!',
                });
            }
        }

        const newAssignment = new Assignment({
            class: classId,
            title,
            description: description || '',
            createdBy: req.user.id,
            dueDate,
            attachmentLinks: attachmentLinks || [],
        });

        await newAssignment.save();

        const populated = await Assignment.findById(newAssignment._id)
            .populate('class', 'name')
            .populate('createdBy', 'name email');

        res.status(201).json({
            message: 'Tạo bài tập thành công!',
            assignment: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// LẤY BÀI TẬP THEO LỚP
// GET /api/assignments/class/:classId
// Quyền: tất cả (đã login)
// ================================================================
exports.getAssignmentsByClass = async (req, res) => {
    try {
        if (!await requireClassAccess(req, res, req.params.classId)) return;
        const assignments = await Assignment.find({ class: req.params.classId })
            .populate('class', 'name')
            .populate('createdBy', 'name email')
            .sort({ createdAt: -1 });

        res.json({
            total: assignments.length,
            assignments,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XEM CHI TIẾT BÀI TẬP
// GET /api/assignments/:id
// Quyền: tất cả (đã login)
// ================================================================
exports.getAssignmentById = async (req, res) => {
    try {
        const assignment = await Assignment.findById(req.params.id)
            .populate('class', 'name students teacher')
            .populate('createdBy', 'name email');

        if (!assignment) {
            return res.status(404).json({ message: 'Không tìm thấy bài tập!' });
        }

        if (!await requireClassAccess(req, res, assignment.class?._id)) return;
        res.json(assignment);
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// CẬP NHẬT BÀI TẬP
// PUT /api/assignments/:id
// Quyền: admin, teacher (GV của lớp đó)
// ================================================================
exports.updateAssignment = async (req, res) => {
    try {
        const { title, description, dueDate, attachmentLinks, status } = req.body;

        const assignment = await Assignment.findById(req.params.id);
        if (!assignment) {
            return res.status(404).json({ message: 'Không tìm thấy bài tập!' });
        }

        // Nếu teacher, kiểm tra có phải người tạo không
        if (req.user.role === 'teacher' && assignment.createdBy.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Bạn không có quyền sửa bài tập này!' });
        }

        const updatedAssignment = await Assignment.findByIdAndUpdate(
            req.params.id,
            { title, description, dueDate, attachmentLinks, status },
            { new: true, runValidators: true }
        )
            .populate('class', 'name')
            .populate('createdBy', 'name email');

        res.json({
            message: 'Cập nhật bài tập thành công!',
            assignment: updatedAssignment,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XÓA BÀI TẬP
// DELETE /api/assignments/:id
// Quyền: admin, teacher (GV tạo bài đó)
// ================================================================
exports.deleteAssignment = async (req, res) => {
    try {
        const assignment = await Assignment.findById(req.params.id);
        if (!assignment) {
            return res.status(404).json({ message: 'Không tìm thấy bài tập!' });
        }

        // Nếu teacher, kiểm tra có phải người tạo không
        if (req.user.role === 'teacher' && assignment.createdBy.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Bạn không có quyền xóa bài tập này!' });
        }

        await require('./submission.model.js').deleteMany({ assignment: assignment._id });
        await Assignment.findByIdAndDelete(req.params.id);

        res.json({ message: 'Xóa bài tập thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// HỌC VIÊN XEM BÀI TẬP CỦA MÌNH
// GET /api/assignments/my
// Quyền: student (đã login)
// Tìm tất cả lớp mà học viên đang học → lấy bài tập của các lớp đó
// ================================================================
exports.getMyAssignments = async (req, res) => {
    try {
        // Tìm các lớp mà học viên đang có mặt
        const activated = await require('../enrollments/model.js').find({ student: req.user.id,
            status: 'confirmed', activatedAt: { $ne: null } }).select('classId');
        const myClasses = await Class.find({ students: req.user.id, $or: [
            { mode: { $ne: 'online' } }, { _id: { $in: activated.map(e => e.classId).filter(Boolean) } },
        ] }).select('_id');
        const allowed = await require('../tuition/access.js').accessible(req.user.id);
        const classIds = myClasses.filter(c => allowed.classes.includes(String(c._id))).map(c => c._id);

        // Lấy tất cả bài tập của các lớp đó
        const assignments = await Assignment.find({ class: { $in: classIds } })
            .populate('class', 'name')
            .populate('createdBy', 'name email')
            .sort({ dueDate: 1 }); // Sắp theo hạn nộp gần nhất

        res.json({
            total: assignments.length,
            assignments,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};
