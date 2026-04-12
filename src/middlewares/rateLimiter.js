const rateLimit = require('express-rate-limit');

// ================================================================
// RATE LIMITER — Chống brute force & DDoS
// ================================================================

// Giới hạn chung cho toàn bộ API: 100 requests / 15 phút / IP
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 phút
    max: 2000,
    message: {
        message: 'Quá nhiều request từ IP này, vui lòng thử lại sau 15 phút!',
    },
    standardHeaders: true,  // Trả header `RateLimit-*`
    legacyHeaders: false,
});

// Giới hạn cho đăng nhập: 5 lần / 15 phút / IP (chống brute force)
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 50,
    message: {
        message: 'Đăng nhập sai quá nhiều lần! Vui lòng thử lại sau 15 phút.',
    },
    standardHeaders: true,
    legacyHeaders: false,
});

// Giới hạn cho đăng ký: 3 lần / 1 giờ / IP (chống spam tài khoản)
const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 50,
    message: {
        message: 'Đã tạo quá nhiều tài khoản! Vui lòng thử lại sau 1 giờ.',
    },
    standardHeaders: true,
    legacyHeaders: false,
});

// Giới hạn cho upload: 20 file / 1 giờ / IP
const uploadLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 20,
    message: {
        message: 'Upload quá nhiều file! Vui lòng thử lại sau.',
    },
    standardHeaders: true,
    legacyHeaders: false,
});

module.exports = {
    globalLimiter,
    loginLimiter,
    registerLimiter,
    uploadLimiter,
};
