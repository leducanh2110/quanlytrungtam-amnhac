const express = require('express');
const router = express.Router();
const authController = require('./controller.js');
const { loginLimiter, registerLimiter } = require('../../middlewares/rateLimiter.js');
const { registerRules, loginRules, handleValidation } = require('../../middlewares/validator.js');

// Đăng ký — có rate limit + validation
router.post('/register', registerLimiter, registerRules, handleValidation, authController.register);

// Đăng nhập — có rate limit + validation
router.post('/login', loginLimiter, loginRules, handleValidation, authController.login);

// Đổi mật khẩu
const { protect } = require('./middleware.js');
const { body } = require('express-validator');
const { rateLimit } = require('express-rate-limit');
const recovery = require('./recovery.js');
const emailLimit = rateLimit({ windowMs: 15 * 60000, limit: 20, standardHeaders: true, legacyHeaders: false,
    message: { message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau 15 phút.' } });
const emailRules = () => body('email').isString().bail().trim().isEmail({ require_tld: false }).isLength({ max: 254 }).normalizeEmail();
const tokenRules = () => body('token').isString().bail().matches(/^[a-f0-9]{64}$/);
router.post('/forgot-password', emailLimit, emailRules(), handleValidation, recovery.forgotPassword);
router.post('/resend-verification', emailLimit, emailRules(), handleValidation, recovery.resendVerification);
router.post('/verify-email', emailLimit, tokenRules(), handleValidation, recovery.verifyEmail);
router.post('/reset-password', emailLimit, tokenRules(),
    body('password').isString().bail().isLength({ min: 6, max: 128 }).matches(/[A-Za-z]/).matches(/[0-9]/).withMessage('Mật khẩu cần 6-128 ký tự, có chữ và số.'),
    handleValidation, recovery.resetPassword);
const profile = require('./profile.js');
router.get('/profile', protect, profile.get);
router.get('/learning-access', protect, require('../enrollments/access.controller.js').get);
router.put('/profile', protect,
    body('name').optional().isString().bail().trim().isLength({ min: 2, max: 50 }).withMessage('Tên phải có 2-50 ký tự.'),
    body('phoneNumber').optional().isString().bail().trim().custom(value => !value || /^(0|\+84)[0-9]{9,10}$/.test(value)).withMessage('Số điện thoại không hợp lệ.'),
    handleValidation, profile.update);
router.post('/avatar', protect, require('../users/avatar-upload.js').single('avatar'), profile.avatar);
router.put('/change-password', protect, authController.changePassword);

module.exports = router;
