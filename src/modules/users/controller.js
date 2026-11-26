const User = require('./model.js');
const bcrypt = require('bcryptjs');
const Enrollment = require('../enrollments/model.js');
const Submission = require('../assignments/submission.model.js');
const Tuition = require('../tuition/legacy.model.js');
const Class = require('../classes/model.js');
const Assignment = require('../assignments/model.js');
const roles = require('./roles.js');

// ==================== HỌC VIÊN / GIẢNG VIÊN ====================

// GET /api/users/profile — Xem thông tin của chính mình
exports.getProfile = async (req, res, next) => {
    try {
        // req.user.id được lấy từ JWT token sau khi qua middleware protect
        const user = await User.findById(req.user.id).select('-password'); // không trả về password
        if (!user) return res.status(404).json({ message: 'Không tìm thấy người dùng!' });
        res.json(await roles.publicUser(user, req.user.role));
    } catch (error) {
        next(error);
    }
};

// PUT /api/users/profile — Cập nhật thông tin cá nhân
exports.updateProfile = async (req, res, next) => {
    try {
        const { name, phoneNumber, avatar } = req.body;

        // Chỉ cho phép cập nhật các trường an toàn, không được tự đổi role
        const updated = await User.findByIdAndUpdate(
            req.user.id,
            { name, phoneNumber, avatar },
            { new: true, runValidators: true } // new: true = trả về document sau khi update
        ).select('-password');

        res.json({ message: 'Cập nhật thành công!', user: await roles.publicUser(updated, req.user.role) });
    } catch (error) {
        next(error);
    }
};

// PUT /api/users/change-password — Đổi mật khẩu
exports.changePassword = require('../auth/passwords.js').change;

// ==================== ADMIN ====================

// GET /api/users — Lấy danh sách tất cả users (có thể lọc theo role)
// Ví dụ: GET /api/users?role=student hoặc GET /api/users?role=teacher
exports.getAllUsers = async (req, res, next) => {
    try {
        const pagination = require('../../shared/utils/pagination.js'), paging = pagination.parse(req.query);
        const { role, search } = req.query;

        // Xây dựng filter linh hoạt
        let filter = {};
        if (role) filter.role = role;
        if (req.query.customers === 'true') filter.role = { $in: ['guest', 'student'] };
        if (roles.isCustomer(role)) {
            const paidIds = await require('../payments/checkout.model.js').distinct('student', roles.paidFilter());
            filter.role = { $in: ['guest', 'student'] };
            const paid = { $or: [{ studentSince: { $type: 'date' } }, { _id: { $in: paidIds } }] };
            Object.assign(filter, role === 'student' ? { $and: [paid] } : { $nor: [paid] });
        }
        if (search) {
            const literal = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            filter.$or = ['name', 'email', 'phoneNumber'].map(field => ({ [field]: { $regex: literal, $options: 'i' } }));
        }

        const optionsOnly = req.query.view === 'options';
        const query = User.find(filter)
            .select(optionsOnly ? 'name email role studentSince' : 'name email role studentSince phoneNumber avatar createdAt')
            .sort({ createdAt: -1, _id: -1 });
        const [users, total] = await Promise.all([pagination.apply(query, paging).lean(), paging ? User.countDocuments(filter) : null]);
        const resolved = (await roles.resolveMany(users)).map(({ studentSince: _since, ...user }) => user);
        if (optionsOnly) { res.set('Cache-Control', 'no-store'); return res.json({ users: resolved, total: total ?? users.length, ...pagination.info(paging, total) }); }
        const studentIds = resolved.filter(user => roles.isCustomer(user.role)).map(user => user._id);
        const summaries = await require('./learning-summary.js')(studentIds);
        const grouped = resolved.map(user => {
            const summary = summaries.get(String(user._id));
            return { ...user, group: user.role === 'teacher' ? 'teachers'
                : user.role === 'admin' ? 'admins' : user.role === 'student' ? 'students' : 'guests',
                ...(summary ? { learning: summary.learning } : {}),
            };
        });

        res.set('Cache-Control', 'no-store');
        res.json({ total: total ?? grouped.length, users: grouped, ...pagination.info(paging, total) });
    } catch (error) {
        next(error);
    }
};

// POST /api/users — Admin tạo user mới
exports.createUser = async (req, res, next) => {
    try {
        const { name, email, password, role, phoneNumber } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({ message: 'Vui lòng nhập tên, email và mật khẩu!' });
        }
        if (String(password).length < 6) {
            return res.status(400).json({ message: 'Mật khẩu phải có ít nhất 6 ký tự!' });
        }

        const validRoles = roles.values;
        if (role && !validRoles.includes(role)) return res.status(400).json({ message: 'Vai trò không hợp lệ.' });
        if (role === 'student') return res.status(400).json({ message: 'Tài khoản mới là Khách. Hệ thống tự chuyển thành Học viên khi thanh toán khóa học hoặc học phí thành công.' });
        const r = role || 'guest';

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
        next(error);
    }
};

// PUT /api/users/:id — Admin cập nhật user (tên, email, SĐT, vai trò, mật khẩu tùy chọn)
exports.updateUserByAdmin = async (req, res, next) => {
    try {
        const { name, email, phoneNumber, role, password } = req.body;
        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ message: 'Không tìm thấy người dùng!' });
        }

        const validRoles = roles.values;

        if (role !== undefined && role !== null && role !== '') {
            if (!validRoles.includes(role)) {
                return res.status(400).json({ message: 'Vai trò không hợp lệ!' });
            }
            if (req.params.id.toString() === req.user.id.toString() && user.role === 'admin' && role !== 'admin') {
                return res.status(400).json({ message: 'Không thể tự gỡ quyền admin của chính mình!' });
            }
            if (roles.isCustomer(role)) {
                const expected = await roles.resolve({ _id: user._id, role: 'guest', studentSince: user.studentSince });
                if (role !== expected) return res.status(400).json({ message: expected === 'guest'
                    ? 'Chỉ chuyển thành Học viên sau khi thanh toán khóa học hoặc học phí thành công.'
                    : 'Tài khoản đã thanh toán khóa học hoặc học phí có vai trò Học viên.' });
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
            require('../auth/passwords.js').apply(user, password);
        }

        await user.save();

        const updated = await User.findById(user._id).select('-password');
        res.json({ message: 'Cập nhật người dùng thành công!', user: await roles.publicUser(updated) });
    } catch (error) {
        next(error);
    }
};

// GET /api/users/:id — Xem chi tiết một user (admin)
exports.getUserById = async (req, res, next) => {
    try {
        const user = await User.findById(req.params.id).select('-password');
        if (!user) return res.status(404).json({ message: 'Không tìm thấy người dùng!' });
        res.json(await roles.publicUser(user));
    } catch (error) {
        next(error);
    }
};

// PUT /api/users/:id/role — Admin đổi role của user
exports.changeRole = async (req, res, next) => {
    try {
        const { role } = req.body;
        const validRoles = roles.values;

        if (!validRoles.includes(role)) {
            return res.status(400).json({ message: 'Vai trò không hợp lệ. Chỉ chấp nhận: guest, student, teacher, admin.' });
        }

        if (req.params.id.toString() === req.user.id.toString() && role !== 'admin') {
            return res.status(400).json({ message: 'Không thể tự gỡ quyền admin của chính mình!' });
        }
        if (roles.isCustomer(role)) {
            const current = await User.findById(req.params.id);
            if (!current) return res.status(404).json({ message: 'Không tìm thấy người dùng!' });
            const expected = await roles.resolve({ _id: current._id, role: 'guest', studentSince: current.studentSince });
            if (role !== expected) return res.status(400).json({ message: 'Vai trò Khách hoặc Học viên được xác định theo thanh toán khóa học và học phí.' });
        }
        const user = await User.findByIdAndUpdate(
            req.params.id,
            { role },
            { new: true }
        ).select('-password');

        if (!user) return res.status(404).json({ message: 'Không tìm thấy người dùng!' });

        res.json({ message: `Đã cập nhật role thành ${role}!`, user });
    } catch (error) {
        next(error);
    }
};

// DELETE /api/users/:id — Admin xóa user
exports.deleteUser = async (req, res, next) => {
    try {
        // Không cho phép admin tự xóa chính mình (dùng .toString() để so sánh đúng type)
        if (req.params.id.toString() === req.user.id.toString()) {
            return res.status(400).json({ message: 'Không thể tự xóa tài khoản của chính mình!' });
        }

        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ message: 'Không tìm thấy người dùng!' });

        // Cleanup dữ liệu liên quan trước khi xóa user
        const userId = req.params.id;
        if (await require('../tuition/model.js').exists({ student: userId })) {
            return res.status(400).json({ message: 'Tài khoản có học phí theo tháng. Không thể xóa lịch sử công nợ/thanh toán.' });
        }
        if (await require('../payments/checkout.model.js').exists({ student: userId })) {
            return res.status(400).json({ message: 'Tài khoản có đơn thanh toán online. Không thể xóa lịch sử và quyền truy cập khóa học.' });
        }
        await Enrollment.deleteMany({ student: userId });
        await Submission.deleteMany({ student: userId });
        await Tuition.deleteMany({ student: userId });
        // Xóa user khỏi danh sách students của các lớp
        await Class.updateMany(
            { students: userId },
            { $pull: { students: userId } }
        );
        // Xóa teacher assignment khỏi các lớp nếu user là teacher
        if (user.role === 'teacher') {
            await Class.updateMany(
                { teacher: userId },
                { $set: { teacher: null } }
            );
        }

        await User.findByIdAndDelete(userId);

        res.json({ message: 'Xóa người dùng thành công!' });
    } catch (error) {
        next(error);
    }
};

// ==================== PUBLIC ====================

// GET /api/users/teachers/public — Lấy danh sách giảng viên (public, không cần đăng nhập)
exports.getTeachersPublic = async (req, res, next) => {
    try { const teachers = await User.find({ role: 'teacher' }).select('name').sort({ name: 1 });
        res.json({ total: teachers.length, teachers: teachers.map(item => ({ _id: item._id, name: item.name })) });
    } catch (error) { next(error); }
};
exports.getTeachersAdmin = async (req, res, next) => {
    try { const teachers = await User.find({ role: 'teacher' }).select('name email').sort({ name: 1 });
        res.set('Cache-Control', 'no-store'); res.json({ total: teachers.length, teachers: teachers.map(item => ({ _id: item._id, name: item.name, email: item.email })) });
    } catch (error) { next(error); }
};
