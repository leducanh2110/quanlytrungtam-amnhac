const requireClassAccess = require('./access.js');
const Attendance = require('./attendance.model.js');
const Class = require('./model.js');

// ================================================================
// GIẢNG VIÊN / ADMIN — Tạo và quản lý điểm danh
// ================================================================

// POST /api/attendance — Tạo buổi điểm danh mới
// Body mẫu:
// {
//   "classId": "abc123",
//   "date": "2025-04-12",
//   "sessionNote": "Học bài Em Của Ngày Hôm Qua",
//   "records": [
//     { "student": "id1", "status": "present", "note": "" },
//     { "student": "id2", "status": "late",    "note": "Trễ 10 phút" },
//     { "student": "id3", "status": "absent",  "note": "Có phép" }
//   ]
// }
exports.createAttendance = async (req, res) => {
    try {
        const { classId, date, sessionNote, records } = req.body;

        // Kiểm tra đủ dữ liệu
        if (!classId || !date || !Array.isArray(records) || records.length === 0) {
            return res.status(400).json({
                message: 'Vui lòng cung cấp đầy đủ: classId, date, records!',
            });
        }

        // Kiểm tra lớp học có tồn tại không
        const foundClass = await Class.findById(classId);
        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        // Kiểm tra ngày đó đã điểm danh chưa
        // Tránh điểm danh trùng cùng 1 lớp 1 ngày
        if (!await requireClassAccess(req, res, classId, true)) return;
        const members = new Set(foundClass.students.map(String));
        if (Number.isNaN(new Date(date).getTime()) || records.some(r => !members.has(String(r.student)))
            || new Set(records.map(r => String(r.student))).size !== records.length) {
            return res.status(400).json({ message: 'Ngày điểm danh không hợp lệ hoặc danh sách có học viên trùng/không thuộc lớp.' });
        }
        const startOfDay = new Date(date);
        startOfDay.setHours(0, 0, 0, 0);

        const endOfDay = new Date(date);
        endOfDay.setHours(23, 59, 59, 999);

        const existed = await Attendance.findOne({
            class: classId,
            date: { $gte: startOfDay, $lte: endOfDay },
        });

        if (existed) {
            return res.status(400).json({
                message: `Lớp này đã được điểm danh ngày ${new Date(date).toLocaleDateString('vi-VN')} rồi! Dùng chức năng cập nhật nếu cần sửa.`,
            });
        }

        // Tạo bản ghi điểm danh
        const attendance = new Attendance({
            class: classId,
            date: new Date(date),
            createdBy: req.user.id,
            sessionNote: sessionNote || '',
            records,
        });

        await attendance.save();

        // Populate để trả về đầy đủ thông tin
        const populated = await Attendance.findById(attendance._id)
            .populate('class', 'name')
            .populate('createdBy', 'name')
            .populate('records.student', 'name email');

        res.status(201).json({
            message: 'Điểm danh thành công!',
            attendance: populated,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// PUT /api/attendance/:id — Cập nhật điểm danh (nếu điểm nhầm)
exports.updateAttendance = async (req, res) => {
    try {
        const { records, sessionNote } = req.body;

        const attendance = await Attendance.findByIdAndUpdate(
            req.params.id,
            { records, sessionNote },
            { new: true }
        )
            .populate('class', 'name')
            .populate('records.student', 'name email');

        if (!attendance) {
            return res.status(404).json({ message: 'Không tìm thấy buổi điểm danh!' });
        }

        res.json({
            message: 'Cập nhật điểm danh thành công!',
            attendance,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// DELETE /api/attendance/:id — Xóa buổi điểm danh
exports.deleteAttendance = async (req, res) => {
    try {
        const attendance = await Attendance.findByIdAndDelete(req.params.id);

        if (!attendance) {
            return res.status(404).json({ message: 'Không tìm thấy buổi điểm danh!' });
        }

        res.json({ message: 'Xóa buổi điểm danh thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ================================================================
// XEM LỊCH SỬ ĐIỂM DANH
// ================================================================

// GET /api/attendance/class/:classId
// Xem tất cả các buổi điểm danh của một lớp (Admin + Giảng viên)
exports.getAttendanceByClass = async (req, res) => {
    try {
        if (!await requireClassAccess(req, res, req.params.classId, true)) return;
        const { classId } = req.params;

        // Kiểm tra lớp tồn tại
        const foundClass = await Class.findById(classId);
        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        const list = await Attendance.find({ class: classId })
            .populate('createdBy', 'name')
            .populate('records.student', 'name email')
            .sort({ date: -1 }); // Mới nhất lên đầu

        // Tính thêm thống kê nhanh cho mỗi buổi
        const result = list.map((session) => {
            const total = session.records.length;
            const presentCount = session.records.filter(
                (r) => r.status === 'present'
            ).length;
            const lateCount = session.records.filter(
                (r) => r.status === 'late'
            ).length;
            const absentCount = session.records.filter(
                (r) => r.status === 'absent'
            ).length;

            return {
                _id: session._id,
                date: session.date,
                sessionNote: session.sessionNote,
                createdBy: session.createdBy,
                records: session.records,
                summary: {
                    total,
                    present: presentCount,
                    late: lateCount,
                    absent: absentCount,
                },
            };
        });

        res.json({
            class: foundClass.name,
            totalSessions: list.length,
            sessions: result,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// GET /api/attendance/my/:classId
// Học viên xem lịch sử điểm danh của BẢN THÂN trong một lớp
exports.getMyAttendance = async (req, res) => {
    try {
        if (!await requireClassAccess(req, res, req.params.classId)) return;
        const { classId } = req.params;

        // Kiểm tra học viên có trong lớp không
        const foundClass = await Class.findById(classId);
        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        const isStudent = foundClass.students
            .map((id) => id.toString())
            .includes(req.user.id.toString());

        if (!isStudent) {
            return res.status(403).json({
                message: 'Bạn không phải học viên của lớp này!',
            });
        }

        // Lấy tất cả buổi điểm danh của lớp
        const sessions = await Attendance.find({ class: classId })
            .sort({ date: 1 }); // Từ cũ đến mới

        // Chỉ lấy record của học viên đang đăng nhập
        const myHistory = sessions.map((session) => {
            const myRecord = session.records.find(
                (r) => r.student.toString() === req.user.id
            );

            return {
                date: session.date,
                sessionNote: session.sessionNote,
                status: myRecord ? myRecord.status : 'absent',
                note: myRecord ? myRecord.note : '',
            };
        });

        // Tính thống kê tổng hợp
        const totalSessions = myHistory.length;
        const presentCount = myHistory.filter(
            (s) => s.status === 'present'
        ).length;
        const lateCount = myHistory.filter((s) => s.status === 'late').length;
        const absentCount = myHistory.filter(
            (s) => s.status === 'absent'
        ).length;

        // Tính tỉ lệ chuyên cần (present + late đều tính là có đi học)
        const attendanceRate =
            totalSessions > 0
                ? (((presentCount + lateCount) / totalSessions) * 100).toFixed(1)
                : 0;

        res.json({
            class: foundClass.name,
            summary: {
                totalSessions,
                present: presentCount,
                late: lateCount,
                absent: absentCount,
                attendanceRate: `${attendanceRate}%`,
            },
            history: myHistory,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// GET /api/attendance/report/:classId
// Báo cáo chuyên cần toàn lớp — Admin / Giảng viên xem
// Trả về thống kê từng học viên: đi bao nhiêu buổi, vắng bao nhiêu, tỉ lệ %
exports.getClassReport = async (req, res) => {
    try {
        if (!await requireClassAccess(req, res, req.params.classId, true)) return;
        const { classId } = req.params;

        const foundClass = await Class.findById(classId).populate(
            'students',
            'name email'
        );

        if (!foundClass) {
            return res.status(404).json({ message: 'Không tìm thấy lớp học!' });
        }

        // Lấy tất cả buổi điểm danh của lớp
        const sessions = await Attendance.find({ class: classId }).sort({
            date: 1,
        });

        const totalSessions = sessions.length;

        // Thống kê từng học viên
        const studentReport = foundClass.students.map((student) => {
            let present = 0;
            let late = 0;
            let absent = 0;

            sessions.forEach((session) => {
                const record = session.records.find(
                    (r) => r.student.toString() === student._id.toString()
                );

                if (!record || record.status === 'absent') {
                    absent++;
                } else if (record.status === 'present') {
                    present++;
                } else if (record.status === 'late') {
                    late++;
                }
            });

            const attendanceRate =
                totalSessions > 0
                    ? (((present + late) / totalSessions) * 100).toFixed(1)
                    : 0;

            return {
                student: {
                    _id: student._id,
                    name: student.name,
                    email: student.email,
                },
                present,
                late,
                absent,
                attendanceRate: `${attendanceRate}%`,
            };
        });

        // Sắp xếp: học viên có tỉ lệ thấp nhất lên đầu (để dễ phát hiện)
        studentReport.sort(
            (a, b) =>
                parseFloat(a.attendanceRate) - parseFloat(b.attendanceRate)
        );

        res.json({
            class: foundClass.name,
            totalSessions,
            studentReport,
        });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};
