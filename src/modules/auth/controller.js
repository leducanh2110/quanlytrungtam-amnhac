const User = require('../users/model.js');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const authEmail = require('./email.js');

// ================================================================
// ĐĂNG KÝ — Với validation nâng cao
// POST /api/auth/register
// ================================================================
exports.register = async (req, res, next) => {
    try {
        const { name, email, password, phoneNumber } = req.body;

        // Kiểm tra email đã tồn tại
        const userExists = await User.findOne({ email });
        if (userExists) {
            return res.status(400).json({ message: 'Email đã được sử dụng!' });
        }

        // Tài khoản công khai luôn là học viên; admin cấp quyền giảng viên.
        const safeRole = 'student';

        const newUser = new User({
            name,
            email,
            password,
            role: safeRole,
            emailVerificationRequired: true,
            phoneNumber: phoneNumber || '',
        });
        await newUser.save();
        let emailSent = false;
        try { emailSent = await authEmail.issue(newUser, 'verification'); }
        catch { console.error('Registration verification email failed; resend is available.'); }

        // Không trả password trong response
        const userResponse = {
            id: newUser._id,
            name: newUser.name,
            email: newUser.email,
            role: newUser.role,
        };

        res.status(201).json({
            message: emailSent ? 'Đăng ký thành công. Kiểm tra email để xác thực tài khoản trước khi đăng nhập.' : 'Tài khoản đã tạo nhưng chưa gửi được email. Vui lòng yêu cầu gửi lại email xác thực.',
            requiresEmailVerification: true,
            emailSent,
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
        const passwordCheck = await require('./passwords.js').verify(password, user.password);
        const isMatch = passwordCheck.valid;
        if (!isMatch) {
            return res.status(401).json({ message: 'Email hoặc mật khẩu không đúng!' });
        }

        if (user.emailVerificationRequired && !user.emailVerifiedAt) {
            return res.status(403).json({ code: 'EMAIL_NOT_VERIFIED', message: 'Vui lòng xác thực email trước khi đăng nhập.' });
        }

        if (passwordCheck.legacy) { require('./passwords.js').apply(user, password); await user.save(); }
        // Tạo token với thời hạn
        const token = jwt.sign(
            { id: user._id, role: user.role, version: user.authVersion || 0 },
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
                phoneNumber: user.phoneNumber || '',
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
exports.changePassword = require('./passwords.js').change;
