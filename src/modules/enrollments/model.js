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
        enum: ['online_self_paced'],
        required: true,
        default: 'online_self_paced'
    },
    accessCode: { type: String, select: false },
    activatedAt: Date,
    paymentOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'Checkout' },
    paymentLockUntil: Date,
    enrolledAt: { type: Date, default: Date.now }
}, { timestamps: true });


module.exports = mongoose.model('Enrollment', enrollmentSchema);
