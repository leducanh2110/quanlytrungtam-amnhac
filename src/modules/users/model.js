const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: { 
        type: String, 
        enum: ['guest', 'student', 'teacher', 'admin'],
        default: 'guest'
    },
    studentSince: Date,
    phoneNumber: { type: String },
    avatar: { type: String, default: '' },
    emailVerificationRequired: { type: Boolean, default: false },
    emailVerifiedAt: Date,
    verificationTokenHash: { type: String, select: false },
    verificationExpiresAt: { type: Date, select: false },
    verificationSentAt: { type: Date, select: false },
    resetTokenHash: { type: String, select: false },
    resetExpiresAt: { type: Date, select: false },
    resetSentAt: { type: Date, select: false },
    authVersion: { type: Number, default: 0 },
}, { timestamps: true }); // Tự động tạo createdAt và updatedAt

const bcrypt = require('bcryptjs');

// Tự động mã hóa mật khẩu trước khi lưu vào DB
userSchema.pre('save', async function () {
    // Nếu mật khẩu không bị thay đổi thì thoát hàm
    if (!this.isModified('password')) return;

    try {
        const salt = await bcrypt.genSalt(10);
        this.password = await bcrypt.hash(this.password, salt);
    } catch (error) {
        throw error;
    }
});

module.exports = mongoose.model('User', userSchema);
