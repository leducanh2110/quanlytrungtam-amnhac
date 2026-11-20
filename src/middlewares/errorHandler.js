// ================================================================
// MIDDLEWARE XỬ LÝ LỖI TẬP TRUNG
// Bắt tất cả lỗi từ controller/middleware, trả response thống nhất
// ================================================================

// Xử lý route không tồn tại (404)
const notFound = (req, res, next) => {
    const error = new Error(`Không tìm thấy: ${req.originalUrl}`);
    res.status(404);
    next(error);
};

// Xử lý lỗi tập trung
const errorHandler = (err, req, res, next) => {
    // Nếu status vẫn là 200 (chưa set) thì đổi thành 500
    let statusCode = err.status || (res.statusCode === 200 ? 500 : res.statusCode);
    let message = err.message;

    // ================================================================
    // XỬ LÝ CÁC LOẠI LỖI MONGOOSE CỤ THỂ
    // ================================================================

    // Lỗi Mongoose: CastError (ID không hợp lệ)
    if (err.name === 'CastError' && err.kind === 'ObjectId') {
        statusCode = 400;
        message = 'ID không hợp lệ!';
    }

    // Lỗi Mongoose: Duplicate key (trùng unique field)
    if (err.code === 11000) {
        statusCode = 400;
        const field = Object.keys(err.keyValue).join(', ');
        message = `Giá trị trùng lặp cho trường: ${field}`;
    }

    // Lỗi Mongoose: Validation Error
    if (err.name === 'ValidationError') {
        statusCode = 400;
        const messages = Object.values(err.errors).map((e) => e.message);
        message = messages.join('. ');
    }

    // Lỗi JWT: Token expired
    if (err.name === 'TokenExpiredError') {
        statusCode = 401;
        message = 'Token đã hết hạn! Vui lòng đăng nhập lại.';
    }

    // Lỗi JWT: Token không hợp lệ
    if (err.name === 'JsonWebTokenError') {
        statusCode = 401;
        message = 'Token không hợp lệ!';
    }

    // Lỗi Multer: File quá lớn
    if (err.code === 'LIMIT_FILE_SIZE') {
        statusCode = 400;
        message = req.originalUrl?.startsWith('/api/about') ? 'Ảnh giới thiệu tối đa 5 MB.' : req.originalUrl?.startsWith('/api/courses') ? 'Ảnh khóa học tối đa 5 MB.' : req.originalUrl?.startsWith('/api/auth/avatar') ? 'Ảnh đại diện tối đa 2MB.' : req.originalUrl?.startsWith('/api/tabs/')
            ? 'File quá lớn! Giới hạn tài liệu tab là 15MB.'
            : 'File quá lớn! Giới hạn 50MB.';
    }

    // Lỗi Multer: Loại file không hỗ trợ
    if (err.message && err.message.includes('Loại file không được hỗ trợ')) {
        statusCode = 400;
    }

    // ================================================================
    // RESPONSE
    // ================================================================
    res.status(statusCode).json({
        message,
        // Chỉ hiện stack trace khi ở môi trường development
        stack: process.env.NODE_ENV === 'production' ? undefined : err.stack,
    });
};

module.exports = { notFound, errorHandler };
