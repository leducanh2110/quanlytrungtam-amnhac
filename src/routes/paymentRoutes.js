const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { protect, adminOnly } = require('../middlewares/authMiddleware');
const { paymentRules, handleValidation, mongoIdParam } = require('../middlewares/validator');

// ================================================================
// GIAO DỊCH (PAYMENT) ROUTES — Admin only
// ================================================================

// Lấy tất cả giao dịch (lọc, phân trang)
// GET /api/payments?type=income&category=hoc_phi&from=2026-01-01&to=2026-12-31
router.get('/', protect, adminOnly, paymentController.getAllPayments);

// Tạo giao dịch mới (có validation)
// POST /api/payments
router.post('/', protect, adminOnly, paymentRules, handleValidation, paymentController.createPayment);

// Xem chi tiết giao dịch
// GET /api/payments/:id
router.get('/:id', protect, adminOnly, paymentController.getPaymentById);

// Cập nhật giao dịch
// PUT /api/payments/:id
router.put('/:id', protect, adminOnly, paymentController.updatePayment);

// Xóa giao dịch
// DELETE /api/payments/:id
router.delete('/:id', protect, adminOnly, paymentController.deletePayment);

module.exports = router;
