const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: { 
        type: String, 
        enum: ['student', 'teacher', 'admin'], 
        default: 'student' 
    },
    phoneNumber: { type: String },
    avatar: { type: String, default: '' },
}, { timestamps: true }); // Tự động tạo createdAt và updatedAt

const bcrypt = require('bcryptjs');

// Tự động mã hóa mật khẩu trước khi lưu vào DB
// Tự động mã hóa mật khẩu trước khi lưu vào DB
userSchema.pre('save', async function () {
    // Nếu mật khẩu không bị thay đổi thì thoát hàm
    if (!this.isModified('password')) return;

    try {
        const bcrypt = require('bcryptjs');
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
    } catch (error) {
        throw error;
    }
});

module.exports = mongoose.model('User', userSchema);