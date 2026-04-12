const User = require('../models/User');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

// ================================================================
// ĐĂNG KÝ — Với validation nâng cao
// POST /api/auth/register
// ================================================================
exports.register = async (req, res, next) => {
    try {
        const { name, email, password, role, phoneNumber } = req.body;

        // Kiểm tra email đã tồn tại
        const userExists = await User.findOne({ email });
        if (userExists) {
            return res.status(400).json({ message: 'Email đã được sử dụng!' });
        }

        // Không cho phép tự đăng ký role admin
        const safeRole = (role === 'admin') ? 'student' : (role || 'student');

        const newUser = new User({
            name,
            email,
            password,
            role: safeRole,
            phoneNumber: phoneNumber || '',
        });
        await newUser.save();

        // Không trả password trong response
        const userResponse = {
            id: newUser._id,
            name: newUser.name,
            email: newUser.email,
            role: newUser.role,
        };

        res.status(201).json({
            message: 'Đăng ký thành công!',
            user: userResponse,
        });
    } catch (error) {
        next(error); // Chuyển lỗi cho errorHandler
    }
};

// ================================================================
// ĐĂNG NHẬP — Với bảo mật nâng cao
// POST /api/auth/login
// ================================================================
exports.login = async (req, res, next) => {
    try {
        const { email, password } = req.body;

        // Tìm user (chọn luôn password để so sánh)
        const user = await User.findOne({ email }).select('+password');
        if (!user) {
            // Trả message chung, không tiết lộ email có tồn tại hay không
            return res.status(401).json({ message: 'Email hoặc mật khẩu không đúng!' });
        }

        // Kiểm tra mật khẩu
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ message: 'Email hoặc mật khẩu không đúng!' });
        }

        // Tạo token với thời hạn
        const token = jwt.sign(
            { id: user._id, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
        );

        res.json({
            message: 'Đăng nhập thành công!',
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                avatar: user.avatar,
            },
        });
    } catch (error) {
        next(error);
    }
};

// ================================================================
// ĐỔI MẬT KHẨU
// PUT /api/auth/change-password
// Quyền: đã đăng nhập
// ================================================================
exports.changePassword = async (req, res, next) => {
    try {
        const { currentPassword, newPassword } = req.body;

        if (!currentPassword || !newPassword) {
            return res.status(400).json({
                message: 'Vui lòng nhập mật khẩu hiện tại và mật khẩu mới!',
            });
        }

        if (newPassword.length < 6) {
            return res.status(400).json({
                message: 'Mật khẩu mới phải ít nhất 6 ký tự!',
            });
        }

        if (!/\d/.test(newPassword) || !/[a-zA-Z]/.test(newPassword)) {
            return res.status(400).json({
                message: 'Mật khẩu mới phải chứa ít nhất 1 chữ cái và 1 chữ số!',
            });
        }

        // Lấy user kèm password
        const user = await User.findById(req.user.id).select('+password');
        if (!user) {
            return res.status(404).json({ message: 'Không tìm thấy người dùng!' });
        }

        // Kiểm tra mật khẩu hiện tại
        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
            return res.status(401).json({ message: 'Mật khẩu hiện tại không đúng!' });
        }

        // Kiểm tra mật khẩu mới khác mật khẩu cũ
        if (currentPassword === newPassword) {
            return res.status(400).json({
                message: 'Mật khẩu mới phải khác mật khẩu hiện tại!',
            });
        }

        // Cập nhật (pre-save hook sẽ hash tự động)
        user.password = newPassword;
        await user.save();

        res.json({ message: 'Đổi mật khẩu thành công!' });
    } catch (error) {
        next(error);
    }
};