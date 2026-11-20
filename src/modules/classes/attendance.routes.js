const express = require('express');
const router = express.Router();
const attendanceController = require('./attendance.controller.js');
const { protect, adminOnly, teacherOrAdmin } = require('../auth/middleware.js');

// ================================================================
// LƯU Ý: Các route cố định đặt TRƯỚC route động /:id
// ================================================================

// Học viên xem lịch sử điểm danh của bản thân trong 1 lớp
// GET /api/attendance/my/:classId
router.get('/my/:classId', protect, attendanceController.getMyAttendance);

// Xem tất cả buổi điểm danh của 1 lớp (admin + giảng viên)
// GET /api/attendance/class/:classId
router.get('/class/:classId', protect, attendanceController.getAttendanceByClass);

// Báo cáo chuyên cần toàn lớp (admin + giảng viên)
// GET /api/attendance/report/:classId
router.get('/report/:classId', protect, attendanceController.getClassReport);

// Tạo buổi điểm danh mới (giảng viên hoặc admin)
// POST /api/attendance
router.post('/', protect, teacherOrAdmin, attendanceController.createAttendance);

// Cập nhật điểm danh nếu điểm nhầm (admin)
// PUT /api/attendance/:id
router.put('/:id', protect, adminOnly, attendanceController.updateAttendance);

// Xóa buổi điểm danh (admin)
// DELETE /api/attendance/:id
router.delete('/:id', protect, adminOnly, attendanceController.deleteAttendance);

module.exports = router;