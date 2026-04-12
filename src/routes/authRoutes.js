const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { loginLimiter, registerLimiter } = require('../middlewares/rateLimiter');
const { registerRules, loginRules, handleValidation } = require('../middlewares/validator');

// Đăng ký — có rate limit + validation
router.post('/register', registerLimiter, registerRules, handleValidation, authController.register);

// Đăng nhập — có rate limit + validation
router.post('/login', loginLimiter, loginRules, handleValidation, authController.login);

// Đổi mật khẩu
const { protect } = require('../middlewares/authMiddleware');
router.put('/change-password', protect, authController.changePassword);

module.exports = router;