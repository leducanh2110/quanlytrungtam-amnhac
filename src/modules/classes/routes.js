const express = require('express');
const router = express.Router();
const classController = require('./controller.js');
const { protect, adminOnly, studentOnly, teacherOrAdmin } = require('../auth/middleware.js');
const { body } = require('express-validator');
const { mongoIdParam, handleValidation } = require('../../middlewares/validator.js');

// ================================================================
// LƯU Ý THỨ TỰ ROUTE RẤT QUAN TRỌNG!
// Route có path cố định (/my, /teaching) phải đặt TRƯỚC route động (/:id)
// Nếu không Express sẽ hiểu "my" là một :id và bị lỗi
// ================================================================

// Học viên xem lớp của mình
// GET /api/classes/my
router.get('/my', protect, studentOnly, classController.getMyClasses);

// Giảng viên xem lớp mình dạy
// GET /api/classes/teaching
router.get('/teaching', protect, teacherOrAdmin, classController.getTeacherClasses);

// Public: lấy danh sách lớp theo khóa học (cho trang đăng ký offline)
// GET /api/classes/by-course/:courseId
router.get('/by-course/:courseId', mongoIdParam('courseId'), handleValidation, classController.getClassesByCourse);

// Admin: xem tất cả lớp học
// GET /api/classes
// GET /api/classes?status=active
// GET /api/classes?course=<id>
router.get('/', protect, adminOnly, classController.getAllClasses);

// Admin: tạo lớp mới
// POST /api/classes
router.post('/', protect, adminOnly, classController.createClass);

// Xem chi tiết 1 lớp (tất cả đều xem được nếu đã đăng nhập)
// GET /api/classes/:id
router.get('/:id', protect, classController.getClassById);

// Admin: cập nhật lớp
// PUT /api/classes/:id
router.put('/:id', protect, adminOnly, classController.updateClass);

// Admin: xóa lớp
// DELETE /api/classes/:id
router.delete('/:id', protect, adminOnly, classController.deleteClass);

// Admin: thêm học viên vào lớp
// POST /api/classes/:id/add-student
// Body: { "studentId": "<id>" }
router.post('/:id/add-student', protect, adminOnly, mongoIdParam(), body('studentId').isString().bail().isMongoId(), handleValidation, classController.addStudentToClass);

// Admin: xóa học viên khỏi lớp
// DELETE /api/classes/:id/remove-student
// Body: { "studentId": "<id>" }
router.delete('/:id/remove-student', protect, adminOnly, classController.removeStudentFromClass);

module.exports = router;
