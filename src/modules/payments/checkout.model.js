const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    kind: { type: String, enum: ['course', 'digital', 'cart', 'tuition'], default: 'course' },
    tuition: { type: mongoose.Schema.Types.ObjectId, ref: 'MonthlyFee', required() { return this.kind === 'tuition' && this.status !== 'cancelled'; } },
    enrollment: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment', required() { return this.kind === 'course' && !this.preparationAbandonedAt && this.status !== 'cancelled'; } },
    cancelledEnrollment: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment' },
    cancelledTuition: { type: mongoose.Schema.Types.ObjectId, ref: 'MonthlyFee' },
    enrollments: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment' }],
    cartKey: String,
    ready: { type: Boolean, default: true },
    preparationToken: { type: String, select: false },
    preparationLockUntil: { type: Date, select: false },
    preparationNextAttemptAt: { type: Date, select: false },
    preparationAttempts: { type: Number, default: 0 },
    preparationError: { type: String, select: false },
    preparationAbandonedAt: Date,
    preparationCleanedAt: { type: Date, select: false },
    retiredEnrollment: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment', select: false },
    lineItems: [{ course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' }, product: { type: mongoose.Schema.Types.ObjectId, ref: 'TabProduct' }, enrollment: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment' }, title: String, price: Number, _id: false }],
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required() { return this.kind !== 'digital'; }, index: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'TabProduct' },
    customerEmail: { type: String, maxlength: 254 },
    customerName: { type: String, maxlength: 100 },
    guestTokenHash: { type: String, select: false },
    digitalDelivery: { type: new mongoose.Schema({
        title: String, tabFilename: String, demoVideoUrl: String, token: String,
    }, { _id: false }), select: false },
    digitalItems: { type: [new mongoose.Schema({
        product: { type: mongoose.Schema.Types.ObjectId, ref: 'TabProduct', required: true },
        title: { type: String, required: true }, price: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
        tabFilename: { type: String, required: true }, demoVideoUrl: { type: String, required: true }, token: { type: String, required: true },
    }, { _id: false })], select: false, default: undefined },
    reference: { type: String, required: true, unique: true },
    amount: { type: Number, required: true, min: 0 },
    digitalAmount: { type: Number, min: 0, validate: Number.isSafeInteger },
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon' },
    couponCode: String,
    discountAmount: { type: Number, default: 0, min: 0 },
    originalAmount: { type: Number, min: 0 },
    accountNumber: { type: String, required: true },
    bank: { type: String, required: true },
    accountName: String,
    status: { type: String, enum: ['pending', 'paid', 'cancelled'], default: 'pending' },
    cancelledAt: Date,
    cancellationReason: String,
    cancellationCleanedAt: Date,
    transactionId: { type: String },
    paidAt: Date,
    expiresAt: Date,
    emailSentAt: Date,
    emailAttempts: { type: Number, default: 0 },
    emailNextAttemptAt: { type: Date, default: Date.now },
    emailLockUntil: Date,
    emailLockToken: { type: String, select: false },
    emailVersion: { type: Number, default: 0 },
    emailResendAt: Date,
    emailDeliveryKey: { type: String, select: false },
    emailDeliveryState: { type: String, enum: ['pending', 'sending', 'sent', 'uncertain'], default: 'pending' },
    emailDeliveryStartedAt: { type: Date, select: false },
    emailProvider: { type: String, select: false },
    emailMessageId: { type: String, select: false },
    emailErrorCode: { type: String, select: false },
    emailWarnings: [{ product: mongoose.Schema.Types.ObjectId, code: String, _id: false }],
    // Freeze the message before making a network request. Retries reuse the
    // same bytes and provider key; private links never appear in checkout DTOs.
    emailPayload: { type: new mongoose.Schema({
        to: String, from: String, subject: String, text: String, html: String, messageId: String,
        brevoSender: { email: String, name: String },
        attachments: [{ filename: String, content: Buffer, _id: false }],
    }, { _id: false }), select: false },
}, { timestamps: true });
schema.pre('validate', function () {
    // Legacy orders are deliberately left unchanged; only new payable orders expire.
    if (this.isNew && this.amount > 0 && !this.expiresAt) this.expiresAt = new Date(Date.now() + 30 * 60000);
});
schema.index({ enrollment: 1 }, { name: 'course_enrollment_unique', unique: true,
    partialFilterExpression: { enrollment: { $type: 'objectId' } } });
schema.index({ cartKey: 1 }, { unique: true, partialFilterExpression: { cartKey: { $type: 'string' } } });
schema.index({ enrollments: 1 });
schema.index({ student: 1, status: 1, kind: 1 });
schema.index({ tuition: 1 }, { unique: true, partialFilterExpression: { tuition: { $type: 'objectId' } } });
schema.index({ guestTokenHash: 1 }, { unique: true, partialFilterExpression: { guestTokenHash: { $type: 'string' } } });
schema.index({ transactionId: 1 }, { unique: true, partialFilterExpression: { transactionId: { $type: 'string' } } });
schema.index({ status: 1, emailSentAt: 1, emailNextAttemptAt: 1 });
schema.index({ ready: 1, preparationAbandonedAt: 1, preparationNextAttemptAt: 1 });
module.exports = mongoose.model('Checkout', schema);
