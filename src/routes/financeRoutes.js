const express = require('express');
const router = express.Router();
const financeController = require('../controllers/financeController');
const { protect, adminOnly } = require('../middlewares/authMiddleware');

// ================================================================
// THỐNG KÊ TÀI CHÍNH ROUTES — Admin only
// ================================================================

// Tổng quan tài chính (Dashboard)
// GET /api/finance/overview?from=2026-01-01&to=2026-12-31
router.get('/overview', protect, adminOnly, financeController.getOverview);

// Doanh thu theo danh mục
// GET /api/finance/by-category?from=2026-01-01&to=2026-12-31&type=income
router.get('/by-category', protect, adminOnly, financeController.getByCategory);

// Doanh thu theo tháng (12 tháng trong năm)
// GET /api/finance/monthly?year=2026
router.get('/monthly', protect, adminOnly, financeController.getMonthlyRevenue);

// Doanh thu theo ngày (trong 1 tháng)
// GET /api/finance/daily?year=2026&month=4
router.get('/daily', protect, adminOnly, financeController.getDailyRevenue);

// Thống kê theo phương thức thanh toán
// GET /api/finance/by-payment-method?from=2026-01-01&to=2026-12-31
router.get('/by-payment-method', protect, adminOnly, financeController.getByPaymentMethod);

// Doanh thu học phí theo khóa học
// GET /api/finance/tuition-by-course?from=2026-01-01&to=2026-12-31
router.get('/tuition-by-course', protect, adminOnly, financeController.getTuitionByCourse);

// So sánh doanh thu 2 khoảng thời gian
// GET /api/finance/compare?from1=...&to1=...&from2=...&to2=...
router.get('/compare', protect, adminOnly, financeController.compareRevenue);

module.exports = router;
