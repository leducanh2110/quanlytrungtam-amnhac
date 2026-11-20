const mongoose = require('mongoose');

const enrollmentSchema = new mongoose.Schema({
    course: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Course', // Tham chiếu đến bảng Course
        required: true 
    },
    student: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', // Tham chiếu đến bảng User
        required: true 
    },
    status: { 
        type: String, 
        enum: ['pending', 'confirmed', 'cancelled'], 
        default: 'pending' 
    },
    enrollmentType: {
        type: String,
        enum: ['online', 'online_self_paced', 'online_1v1', 'online_group', 'offline_class', 'offline_1v1'],
        required: true,
        default: 'online'
    },
    // Trỏ tới Lớp nếu chọn Học theo nhóm offline
    classId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Class',
        default: null
    },
    // Trỏ tới Giảng viên nếu chọn Học kèm 1v1 offline
    teacherId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    // Thời gian học yêu cầu (chỉ dùng cho 1v1)
    preferredTime: {
        type: String,
        default: ''
    },
    // Ảnh chụp minh chứng thanh toán
    paymentProof: {
        type: String,
        default: null
    },
    // Lý do từ chối (nếu có)
    rejectionReason: {
        type: String,
        default: ''
    },
    accessCode: { type: String, select: false },
    activatedAt: Date,
    paymentOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'Checkout' },
    paymentLockUntil: Date,
    classAssignmentLockUntil: { type: Date, select: false },
    enrolledAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('Enrollment', enrollmentSchema);
