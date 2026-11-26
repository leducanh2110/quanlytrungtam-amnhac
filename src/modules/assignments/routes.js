const express = require('express');
const router = express.Router();
const assignmentController = require('./controller.js');
const { protect, teacherOrAdmin, studentOnly } = require('../auth/middleware.js');
const { assignmentRules, handleValidation } = require('../../middlewares/validator.js');

// ================================================================
// BÀI TẬP ROUTES
// ================================================================

// Học viên xem bài tập của mình (phải đặt TRƯỚC /:id)
// GET /api/assignments/my
router.get('/my', protect, studentOnly, assignmentController.getMyAssignments);

// Lấy bài tập theo lớp
// GET /api/assignments/class/:classId
router.get('/class/:classId', protect, assignmentController.getAssignmentsByClass);

// Tạo bài tập mới
// POST /api/assignments
router.post('/', protect, teacherOrAdmin, assignmentRules, handleValidation, assignmentController.createAssignment);

// Xem chi tiết bài tập
// GET /api/assignments/:id
router.get('/:id', protect, assignmentController.getAssignmentById);

// Cập nhật bài tập
// PUT /api/assignments/:id
router.put('/:id', protect, teacherOrAdmin, assignmentController.updateAssignment);

// Xóa bài tập
// DELETE /api/assignments/:id
router.delete('/:id', protect, teacherOrAdmin, assignmentController.deleteAssignment);

module.exports = router;
