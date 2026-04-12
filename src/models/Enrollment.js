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
        enum: ['online', 'offline_class', 'offline_1v1'],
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
    enrolledAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('Enrollment', enrollmentSchema);