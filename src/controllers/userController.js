const User = require('../models/User');
const bcrypt = require('bcryptjs');

// ==================== HỌC VIÊN / GIẢNG VIÊN ====================

// GET /api/users/profile — Xem thông tin của chính mình
exports.getProfile = async (req, res) => {
    try {
        // req.user.id được lấy từ JWT token sau khi qua middleware protect
        const user = await User.findById(req.user.id).select('-password'); // không trả về password
        if (!user) return res.status(404).json({ message: 'Không tìm thấy người dùng!' });
        res.json(user);
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// PUT /api/users/profile — Cập nhật thông tin cá nhân
exports.updateProfile = async (req, res) => {
    try {
        const { name, phoneNumber, avatar } = req.body;

        // Chỉ cho phép cập nhật các trường an toàn, không được tự đổi role
        const updated = await User.findByIdAndUpdate(
            req.user.id,
            { name, phoneNumber, avatar },
            { new: true, runValidators: true } // new: true = trả về document sau khi update
        ).select('-password');

        res.json({ message: 'Cập nhật thành công!', user: updated });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// PUT /api/users/change-password — Đổi mật khẩu
exports.changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        // Kiểm tra đủ dữ liệu
        if (!currentPassword || !newPassword) {
            return res.status(400).json({ message: 'Vui lòng nhập đầy đủ mật khẩu cũ và mật khẩu mới!' });
        }
        if (newPassword.length < 6) {
            return res.status(400).json({ message: 'Mật khẩu mới phải có ít nhất 6 ký tự!' });
        }

        // Lấy user kèm password (vì bình thường ta .select('-password'))
        const user = await User.findById(req.user.id);

        // So sánh mật khẩu cũ
        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Mật khẩu hiện tại không đúng!' });
        }

        // Gán mật khẩu mới — pre('save') hook trong User.js sẽ tự động hash
        user.password = newPassword;
        await user.save();

        res.json({ message: 'Đổi mật khẩu thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ==================== ADMIN ====================

// GET /api/users — Lấy danh sách tất cả users (có thể lọc theo role)
// Ví dụ: GET /api/users?role=student hoặc GET /api/users?role=teacher
exports.getAllUsers = async (req, res) => {
    try {
        const { role, search } = req.query;

        // Xây dựng filter linh hoạt
        let filter = {};
        if (role) filter.role = role;
        if (search) {
            // Tìm kiếm theo tên hoặc email (không phân biệt hoa thường)
            filter.$or = [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } }
            ];
        }

        const users = await User.find(filter)
            .select('-password')
            .sort({ createdAt: -1 }); // mới nhất lên đầu

        res.json({ total: users.length, users });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// POST /api/users — Admin tạo user mới
exports.createUser = async (req, res) => {
    try {
        const { name, email, password, role, phoneNumber } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({ message: 'Vui lòng nhập tên, email và mật khẩu!' });
        }
        if (String(password).length < 6) {
            return res.status(400).json({ message: 'Mật khẩu phải có ít nhất 6 ký tự!' });
        }

        const validRoles = ['student', 'teacher', 'admin'];
        const r = validRoles.includes(role) ? role : 'student';

        const emailTrim = String(email).trim();
        const exists = await User.findOne({ email: emailTrim });
        if (exists) {
            return res.status(400).json({ message: 'Email đã được sử dụng!' });
        }

        const newUser = new User({
            name: String(name).trim(),
            email: emailTrim,
            password,
            role: r,
            phoneNumber: phoneNumber != null ? String(phoneNumber).trim() : '',
        });
        await newUser.save();

        const created = await User.findById(newUser._id).select('-password');
        res.status(201).json({ message: 'Tạo người dùng thành công!', user: created });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// PUT /api/users/:id — Admin cập nhật user (tên, email, SĐT, vai trò, mật khẩu tùy chọn)
exports.updateUserByAdmin = async (req, res) => {
    try {
        const { name, email, phoneNumber, role, password } = req.body;
        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ message: 'Không tìm thấy người dùng!' });
        }

        const validRoles = ['student', 'teacher', 'admin'];

        if (role !== undefined && role !== null && role !== '') {
            if (!validRoles.includes(role)) {
                return res.status(400).json({ message: 'Vai trò không hợp lệ!' });
            }
            if (req.params.id === req.user.id && user.role === 'admin' && role !== 'admin') {
                return res.status(400).json({ message: 'Không thể tự gỡ quyền admin của chính mình!' });
            }
            user.role = role;
        }

        if (name !== undefined && String(name).trim()) {
            user.name = String(name).trim();
        }

        if (email !== undefined && String(email).trim()) {
            const emailTrim = String(email).trim();
            const dup = await User.findOne({ email: emailTrim, _id: { $ne: user._id } });
            if (dup) {
                return res.status(400).json({ message: 'Email đã được sử dụng bởi tài khoản khác!' });
            }
            user.email = emailTrim;
        }

        if (phoneNumber !== undefined) {
            user.phoneNumber = phoneNumber != null ? String(phoneNumber).trim() : '';
        }

        if (password !== undefined && String(password).trim()) {
            if (String(password).length < 6) {
                return res.status(400).json({ message: 'Mật khẩu mới phải có ít nhất 6 ký tự!' });
            }
            user.password = password;
        }

        await user.save();

        const updated = await User.findById(user._id).select('-password');
        res.json({ message: 'Cập nhật người dùng thành công!', user: updated });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// GET /api/users/:id — Xem chi tiết một user (admin)
exports.getUserById = async (req, res) => {
    try {
        const user = await User.findById(req.params.id).select('-password');
        if (!user) return res.status(404).json({ message: 'Không tìm thấy người dùng!' });
        res.json(user);
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// PUT /api/users/:id/role — Admin đổi role của user
exports.changeRole = async (req, res) => {
    try {
        const { role } = req.body;
        const validRoles = ['student', 'teacher', 'admin'];

        if (!validRoles.includes(role)) {
            return res.status(400).json({ message: 'Role không hợp lệ! Chỉ chấp nhận: student, teacher, admin' });
        }

        const user = await User.findByIdAndUpdate(
            req.params.id,
            { role },
            { new: true }
        ).select('-password');

        if (!user) return res.status(404).json({ message: 'Không tìm thấy người dùng!' });

        res.json({ message: `Đã cập nhật role thành ${role}!`, user });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// DELETE /api/users/:id — Admin xóa user
exports.deleteUser = async (req, res) => {
    try {
        // Không cho phép admin tự xóa chính mình
        if (req.params.id === req.user.id) {
            return res.status(400).json({ message: 'Không thể tự xóa tài khoản của chính mình!' });
        }

        const user = await User.findByIdAndDelete(req.params.id);
        if (!user) return res.status(404).json({ message: 'Không tìm thấy người dùng!' });

        res.json({ message: 'Xóa người dùng thành công!' });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};

// ==================== PUBLIC ====================

// GET /api/users/teachers/public — Lấy danh sách giảng viên (public, không cần đăng nhập)
exports.getTeachersPublic = async (req, res) => {
    try {
        const teachers = await User.find({ role: 'teacher' })
            .select('name email phoneNumber')
            .sort({ name: 1 });

        res.json({ total: teachers.length, teachers });
    } catch (error) {
        res.status(500).json({ message: 'Lỗi server', error: error.message });
    }
};