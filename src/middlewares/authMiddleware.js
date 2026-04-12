const jwt = require('jsonwebtoken');
const User = require('../models/User');

// ================================================================
// PROTECT — Xác thực JWT Token
// Kiểm tra token, verify, và đính kèm user info vào request
// ================================================================
const protect = async (req, res, next) => {
    let token = req.headers.authorization;

    if (!token || !token.startsWith('Bearer')) {
        return res.status(401).json({ message: 'Bạn không có quyền truy cập (Thiếu Token)!' });
    }

    try {
        // Lấy token từ chuỗi "Bearer <token>"
        token = token.split(' ')[1];

        // Giải mã token
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Kiểm tra user còn tồn tại trong DB không
        // (phòng trường hợp user bị xóa sau khi tạo token)
        const user = await User.findById(decoded.id).select('-password');
        if (!user) {
            return res.status(401).json({ message: 'Tài khoản không còn tồn tại!' });
        }

        // Lưu thông tin user vào request
        req.user = {
            id: user._id,
            role: user.role,
            name: user.name,
            email: user.email,
        };

        next();
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ message: 'Token đã hết hạn! Vui lòng đăng nhập lại.' });
        }
        if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({ message: 'Token không hợp lệ!' });
        }
        return res.status(401).json({ message: 'Xác thực thất bại!' });
    }
};

// ================================================================
// ADMIN ONLY — Chỉ Admin
// ================================================================
const adminOnly = (req, res, next) => {
    if (req.user && req.user.role === 'admin') {
        next();
    } else {
        res.status(403).json({ message: 'Chỉ Admin mới có quyền thực hiện hành động này!' });
    }
};

// ================================================================
// TEACHER OR ADMIN — Giảng viên hoặc Admin
// ================================================================
const teacherOrAdmin = (req, res, next) => {
    if (req.user && (req.user.role === 'admin' || req.user.role === 'teacher')) {
        next();
    } else {
        res.status(403).json({ message: 'Cần quyền Giảng viên hoặc Admin để thực hiện hành động này!' });
    }
};

module.exports = { protect, adminOnly, teacherOrAdmin };