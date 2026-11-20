const express = require('express');
const router = express.Router();
const enrollmentController = require('./controller.js');
const { protect, adminOnly } = require('../auth/middleware.js');

// Học viên đăng ký (Cần login) - API cũ
router.post('/subscribe', protect, enrollmentController.enrollCourse);

// Học viên xem danh sách đăng ký của mình (Cần login)
router.get('/my', protect, enrollmentController.getMyEnrollments);

// Admin xem danh sách (Cần quyền Admin) - Cập nhật để hỗ trợ danh sách duyệt
router.get('/admin/list', protect, adminOnly, enrollmentController.getEnrollments);

// Tính năng Đăng ký Khóa học Nâng cao (Có minh chứng thanh toán)
router.post('/request', protect, (req, res, next) => {
    if (!['offline_class', 'offline_1v1'].includes(req.body.type)) {
        return res.status(410).json({ message: 'Vui lòng đăng ký online bằng luồng thanh toán QR mới.' });
    }
    next();
}, enrollmentController.requestEnrollment);
router.patch('/:id/approve', protect, adminOnly, enrollmentController.approveEnrollment);
router.patch('/:id/reject', protect, adminOnly, enrollmentController.rejectEnrollment);

module.exports = router;
