const mongoose = require('mongoose');

const tuitionSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: [true, 'Vui lòng nhập tên đợt thu học phí (VD: Học phí tháng 4)'],
            trim: true,
        },
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        class: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Class',
            required: true,
        },
        amount: {
            type: Number,
            required: [true, 'Vui lòng nhập số tiền cần đóng'],
            min: [0, 'Số tiền không hợp lệ'],
        },
        dueDate: {
            type: Date,
            required: [true, 'Vui lòng nhập hạn đóng học phí'],
        },
        status: {
            type: String,
            enum: ['pending', 'submitted', 'approved', 'rejected'],
            default: 'pending',
        },
        paymentProof: {
            type: String, // URL/path tới ảnh chụp màn hình
            default: '',
        },
        rejectionReason: {
            type: String, // Lý do từ chối nếu status = rejected
            default: '',
        },
        paidAt: {
            type: Date,
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
    },
    {
        timestamps: true,
    }
);

// Indexes
tuitionSchema.index({ student: 1, class: 1 });
tuitionSchema.index({ status: 1 });

module.exports = mongoose.model('Tuition', tuitionSchema);
