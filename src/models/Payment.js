const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
    {
        // Loại giao dịch: thu hoặc chi
        type: {
            type: String,
            enum: ['income', 'expense'],
            required: [true, 'Phải chọn loại giao dịch (thu/chi)!'],
        },

        // Danh mục giao dịch
        category: {
            type: String,
            enum: [
                // Thu
                'hoc_phi',           // Học phí
                'ban_san_pham',      // Bán sản phẩm / phụ kiện
                'ban_khoa_hoc',      // Bán khóa học online
                'thu_khac',          // Thu khác

                // Chi
                'luong_giang_vien',  // Lương giảng viên
                'thue_mat_bang',     // Thuê mặt bằng
                'dien_nuoc',         // Điện nước
                'mua_thiet_bi',      // Mua thiết bị / nhập hàng
                'marketing',         // Marketing / quảng cáo
                'bao_tri',           // Bảo trì sửa chữa
                'chi_khac',          // Chi khác
            ],
            required: [true, 'Phải chọn danh mục giao dịch!'],
        },

        // Số tiền (VNĐ) — luôn dương
        amount: {
            type: Number,
            required: [true, 'Phải nhập số tiền!'],
            min: [0, 'Số tiền không được âm!'],
        },

        // Mô tả giao dịch
        description: {
            type: String,
            default: '',
        },

        // Ngày giao dịch
        paymentDate: {
            type: Date,
            required: [true, 'Phải nhập ngày giao dịch!'],
            default: Date.now,
        },

        // Phương thức thanh toán
        paymentMethod: {
            type: String,
            enum: ['cash', 'bank_transfer', 'momo', 'zalopay', 'credit_card', 'other'],
            default: 'cash',
        },

        // Tham chiếu đến các đối tượng liên quan (không bắt buộc)
        // Dùng để liên kết giao dịch với học viên, khóa học, sản phẩm...
        relatedStudent: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },

        relatedCourse: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            default: null,
        },

        relatedProduct: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Product',
            default: null,
        },

        relatedEnrollment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Enrollment',
            default: null,
        },

        // Trạng thái thanh toán
        status: {
            type: String,
            enum: ['completed', 'pending', 'cancelled', 'refunded'],
            default: 'completed',
        },

        // Số biên lai / mã giao dịch
        receiptNumber: {
            type: String,
            default: '',
        },

        // Ghi chú thêm
        note: {
            type: String,
            default: '',
        },

        // Người tạo giao dịch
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

// Index tìm nhanh
paymentSchema.index({ type: 1, paymentDate: -1 });
paymentSchema.index({ category: 1 });
paymentSchema.index({ paymentDate: -1 });
paymentSchema.index({ status: 1 });
paymentSchema.index({ relatedStudent: 1 });

module.exports = mongoose.model('Payment', paymentSchema);
