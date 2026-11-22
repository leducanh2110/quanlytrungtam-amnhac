const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, match: /^[A-Z0-9_-]{2,40}$/ },
    discountType: { type: String, enum: ['percentage', 'fixed'], required: true },
    discountValue: { type: Number, required: true, min: 0 },
    minOrderAmount: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    maxDiscount: { type: Number, min: 0, validate: { validator: value => value == null || Number.isSafeInteger(value) } },
    usageLimit: { type: Number, default: null, min: 1, validate: { validator: value => value == null || Number.isSafeInteger(value) } },
    usedCount: { type: Number, default: 0, min: 0 },
    usedBy: [{ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, usedAt: { type: Date, default: Date.now }, checkout: mongoose.Schema.Types.ObjectId, latePayment: Boolean }],
    reservations: [{ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        checkout: { type: mongoose.Schema.Types.ObjectId, required: true }, expiresAt: { type: Date, required: true }, _id: false }],
    applicableCourses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
    startDate: Date,
    endDate: Date,
    isActive: { type: Boolean, default: true },
}, { timestamps: true });
schema.pre('validate', function () {
    if (this.discountType === 'percentage' && this.discountValue > 100) this.invalidate('discountValue', 'Phần trăm giảm phải từ 0 đến 100.');
    if (this.discountType === 'fixed' && !Number.isSafeInteger(this.discountValue)) this.invalidate('discountValue', 'Số tiền giảm phải là số nguyên.');
    if (this.startDate && this.endDate && this.startDate > this.endDate) this.invalidate('endDate', 'Ngày kết thúc phải sau ngày bắt đầu.');
    if (this.usageLimit != null && this.usageLimit < this.usedCount) this.invalidate('usageLimit', 'Giới hạn không thể nhỏ hơn số lượt đã dùng.');
});
module.exports = mongoose.model('Coupon', schema);
