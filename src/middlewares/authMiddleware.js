const jwt = require('jsonwebtoken');

const protect = (req, res, next) => {
    let token = req.headers.authorization;

    if (token && token.startsWith('Bearer')) {
        try {
            // Lấy token từ chuỗi "Bearer <token>"
            token = token.split(' ')[1];
            
            // Giải mã token
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            
            // Lưu thông tin user vào request để dùng ở các hàm sau
            req.user = decoded;
            next();
        } catch (error) {
            res.status(401).json({ message: "Token không hợp lệ!" });
        }
    } else {
        res.status(401).json({ message: "Bạn không có quyền truy cập (Thiếu Token)!" });
    }
};

// Middleware kiểm tra quyền Admin
const adminOnly = (req, res, next) => {
    if (req.user && req.user.role === 'admin') {
        next();
    } else {
        res.status(403).json({ message: "Chỉ Admin mới có quyền thực hiện hành động này!" });
    }
};

module.exports = { protect, adminOnly };