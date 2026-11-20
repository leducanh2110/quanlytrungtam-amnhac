const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    targetKey: { type: String, required: true },
    period: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
    title: { type: String, required: true, maxlength: 200 },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    enrollment: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment' },
    enrollmentType: { type: String, required: true, enum: ['offline_class', 'offline_1v1', 'online_1v1', 'online_group'] },
    studentName: String, studentEmail: String, courseTitle: String, className: String,
    amount: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    dueDate: { type: Date, required: true },
    status: { type: String, enum: ['pending', 'paid'], default: 'pending' },
    paidAt: Date,
    checkout: { type: mongoose.Schema.Types.ObjectId, ref: 'Checkout' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    noticeSentAt: Date,
    noticeAttempts: { type: Number, default: 0 },
    noticeNextAttemptAt: { type: Date, default: Date.now },
    noticeLockUntil: { type: Date, select: false },
}, { timestamps: true });
schema.index({ targetKey: 1, period: 1 }, { unique: true });
schema.index({ enrollment: 1, period: 1 }, { unique: true, partialFilterExpression: { enrollment: { $type: 'objectId' } } });
schema.index({ student: 1, status: 1, dueDate: 1 });
schema.index({ class: 1, period: 1, status: 1 });
schema.index({ noticeSentAt: 1, noticeNextAttemptAt: 1 });
module.exports = mongoose.model('MonthlyFee', schema);
