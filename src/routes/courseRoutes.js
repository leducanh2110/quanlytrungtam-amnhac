const express = require('express');
const router = express.Router();
const courseController = require('../controllers/courseController');
const { protect, adminOnly } = require('../middlewares/authMiddleware');

// Lấy danh sách khóa học
router.get('/', courseController.getAllCourses);

// Chi tiết khóa học (public)
router.get('/:id', courseController.getCourseById);

// Tạo khóa học mới (Cần bảo mật)
router.post('/', protect, adminOnly, courseController.createCourse);



// Sửa: PUT /api/courses/:id
router.put('/:id', protect, adminOnly, courseController.updateCourse);

// Xóa: DELETE /api/courses/:id
router.delete('/:id', protect, adminOnly, courseController.deleteCourse);

module.exports = router;