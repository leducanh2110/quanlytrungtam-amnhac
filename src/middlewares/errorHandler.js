const { randomUUID } = require('node:crypto');

const notFound = (req, res, next) => {
    res.status(404);
    next(Object.assign(new Error('Không tìm thấy đường dẫn.'), { status: 404 }));
};

const errorHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);
    const candidate = Number(err.status || err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500));
    let statusCode = Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : 500;
    let message = err.message || 'Yêu cầu không thành công.';
    if (err.name === 'CastError') { statusCode = 400; message = 'ID hoặc giá trị không hợp lệ!'; }
    if (err.code === 11000) { statusCode = 400; message = 'Dữ liệu trùng lặp. Vui lòng kiểm tra lại.'; }
    if (err.name === 'ValidationError') { statusCode = 400; message = 'Dữ liệu không hợp lệ. Vui lòng kiểm tra các trường đã nhập.'; }
    if (err.name === 'TokenExpiredError') { statusCode = 401; message = 'Token đã hết hạn! Vui lòng đăng nhập lại.'; }
    if (err.name === 'JsonWebTokenError') { statusCode = 401; message = 'Token không hợp lệ!'; }
    if (err.code === 'LIMIT_FILE_SIZE') {
        statusCode = 400;
        message = req.originalUrl?.startsWith('/api/about') ? 'Ảnh giới thiệu tối đa 5 MB.' : req.originalUrl?.startsWith('/api/courses') ? 'Ảnh khóa học tối đa 5 MB.' : req.originalUrl?.startsWith('/api/auth/avatar') ? 'Ảnh đại diện tối đa 2MB.' : req.originalUrl?.startsWith('/api/tabs/')
            ? 'File quá lớn! Giới hạn tài liệu tab là 15MB.' : 'File quá lớn! Giới hạn 50MB.';
    } else if (err.name === 'MulterError') { statusCode = 400; message = 'Tệp tải lên không hợp lệ.'; }
    if (err.message?.includes('Loại file không được hỗ trợ')) { statusCode = 400; message = 'Loại file không được hỗ trợ.'; }
    if (err.type === 'entity.parse.failed') { statusCode = 400; message = 'Dữ liệu JSON không hợp lệ.'; }
    if (err.type === 'entity.too.large') { statusCode = 413; message = 'Dữ liệu yêu cầu quá lớn.'; }

    let requestId;
    if (statusCode >= 500) {
        requestId = randomUUID();
        // Log only an allowlisted category. Messages, stacks, URLs, request data
        // and provider responses may contain private links or credentials.
        const names = new Set(['MongoNetworkError', 'MongoServerError', 'MongoServerSelectionError', 'ValidationError', 'TypeError']);
        console.error(`[api] ${JSON.stringify({ requestId, status: statusCode, category: names.has(err.name) ? err.name : 'InternalError' })}`);
        if (!err.expose) message = 'Hệ thống tạm thời không xử lý được yêu cầu. Vui lòng thử lại sau.';
    }
    res.status(statusCode).json({ message, ...(requestId ? { requestId } : {}),
        ...(process.env.NODE_ENV === 'development' ? { stack: err.stack } : {}) });
};

module.exports = { notFound, errorHandler };
