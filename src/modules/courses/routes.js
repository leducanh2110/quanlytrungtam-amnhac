const express = require('express');
const router = express.Router();
const courseController = require('./controller.js');
const { protect, adminOnly } = require('../auth/middleware.js');
const { courseRules, courseUpdateRules, courseFilterRules, mongoIdParam, handleValidation } = require('../../middlewares/validator.js');
const { param } = require('express-validator');
const courseImageUpload = require('./image-upload.js');

// Lấy danh sách khóa học
router.get('/', courseFilterRules, handleValidation, courseController.getAllCourses);
router.get('/manage', protect, adminOnly, courseFilterRules, handleValidation, courseController.getAllCourses);

// Chi tiết khóa học (public)
router.get('/:id', param('id').isString().bail().isLength({ min: 1, max: 250 }).matches(/^[a-z0-9-]+$/i), handleValidation, courseController.getCourseById);

// Tạo khóa học mới (Cần bảo mật)
router.post('/', protect, adminOnly, courseImageUpload, courseRules, handleValidation, courseController.createCourse);



// Sửa: PUT /api/courses/:id
router.put('/:id', protect, adminOnly, mongoIdParam(), handleValidation, courseImageUpload, courseUpdateRules, handleValidation, courseController.updateCourse);

// Xóa: DELETE /api/courses/:id
router.delete('/:id', protect, adminOnly, mongoIdParam(), handleValidation, courseController.deleteCourse);

module.exports = router;
