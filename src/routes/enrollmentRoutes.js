const express = require('express');
const router = express.Router();
const enrollmentController = require('../controllers/enrollmentController');
const { protect, adminOnly } = require('../middlewares/authMiddleware');

// Học viên đăng ký (Cần login)
router.post('/subscribe', protect, enrollmentController.enrollCourse);

// Admin xem danh sách (Cần quyền Admin)
router.get('/admin/list', protect, adminOnly, enrollmentController.getEnrollments);

module.exports = router;