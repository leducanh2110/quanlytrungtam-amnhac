const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
// Lấy thông tin user hiện tại nếu có qua middleware authMiddleware (nhưng không bắt buộc phải đăng nhập)
const { protect, adminOnly } = require('../middlewares/authMiddleware');

router.post('/', orderController.createOrder); // Guest or User
router.get('/my', protect, orderController.getMyOrders);
router.get('/', protect, adminOnly, orderController.getAllOrders);
router.patch('/:id/status', protect, adminOnly, orderController.updateOrderStatus);

module.exports = router;
