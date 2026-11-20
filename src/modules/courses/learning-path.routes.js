const express = require('express');
const router = express.Router();
const learningPathController = require('./learning-path.controller.js');
const { protect, adminOnly, teacherOrAdmin } = require('../auth/middleware.js');

// ================================================================
// LỘ TRÌNH HỌC TẬP ROUTES
// ================================================================

// Lấy tất cả lộ trình
// GET /api/learning-paths
router.get('/', protect, learningPathController.getAllLearningPaths);

// Lấy lộ trình theo khóa học (public — trang chi tiết khóa học không cần đăng nhập)
// GET /api/learning-paths/course/:courseId
router.get('/course/:courseId', (req, res, next) => req.get('Authorization') ? protect(req, res, next) : next(), learningPathController.getLearningPathByCourse);

// Tạo lộ trình mới
// POST /api/learning-paths
router.post('/', protect, teacherOrAdmin, learningPathController.createLearningPath);

// Xem chi tiết lộ trình
// GET /api/learning-paths/:id
router.get('/:id', protect, learningPathController.getLearningPathById);

// Cập nhật lộ trình
// PUT /api/learning-paths/:id
router.put('/:id', protect, teacherOrAdmin, learningPathController.updateLearningPath);

// Xóa lộ trình (chỉ admin)
// DELETE /api/learning-paths/:id
router.delete('/:id', protect, adminOnly, learningPathController.deleteLearningPath);

// Thêm chủ đề vào lộ trình
// POST /api/learning-paths/:id/topics
router.post('/:id/topics', protect, teacherOrAdmin, learningPathController.addTopic);

// Sửa chủ đề
// PUT /api/learning-paths/:id/topics/:topicId
router.put('/:id/topics/:topicId', protect, teacherOrAdmin, learningPathController.updateTopic);

// Xóa chủ đề
// DELETE /api/learning-paths/:id/topics/:topicId
router.delete('/:id/topics/:topicId', protect, teacherOrAdmin, learningPathController.removeTopic);

module.exports = router;
