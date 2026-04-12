const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { protect, adminOnly } = require('../middlewares/authMiddleware');

// ===== Route của chính người dùng (cần đăng nhập) =====
// GET  /api/users/profile  → xem thông tin bản thân
// PUT  /api/users/profile  → cập nhật thông tin
// PUT  /api/users/change-password → đổi mật khẩu
router.get('/profile', protect, userController.getProfile);
router.put('/profile', protect, userController.updateProfile);
router.put('/change-password', protect, userController.changePassword);

// ===== Route Public =====
// GET /api/users/teachers/public — Lấy danh sách GV (không cần đăng nhập)
router.get('/teachers/public', userController.getTeachersPublic);

// ===== Route của Admin =====
// GET    /api/users          → danh sách
// POST   /api/users          → tạo user
// GET    /api/users/:id      → chi tiết
// PUT    /api/users/:id/role → đổi role (giữ tương thích)
// PUT    /api/users/:id      → sửa user
// DELETE /api/users/:id      → xóa
router.get('/', protect, adminOnly, userController.getAllUsers);
router.post('/', protect, adminOnly, userController.createUser);
router.get('/:id', protect, adminOnly, userController.getUserById);
router.put('/:id/role', protect, adminOnly, userController.changeRole);
router.put('/:id', protect, adminOnly, userController.updateUserByAdmin);
router.delete('/:id', protect, adminOnly, userController.deleteUser);

module.exports = router;