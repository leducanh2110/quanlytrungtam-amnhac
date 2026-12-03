const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    _id: { type: String, required: true }, // Original numeric SePay transaction ID.
    fingerprint: { type: String, required: true, select: false },
    amount: { type: Number, required: true },
    accountNumber: { type: String, required: true, select: false },
    gateway: { type: String, select: false },
    subAccount: { type: String, select: false },
    direction: { type: String, enum: ['in', 'out'], required: true },
    references: [String],
    content: { type: String, select: false },
    source: { type: String, enum: ['webhook', 'backfill'], required: true },
    state: { type: String, enum: ['received', 'matched', 'review', 'ignored', 'failed'], default: 'received' },
    reason: String,
    checkout: { type: mongoose.Schema.Types.ObjectId, ref: 'Checkout' },
    resolution: {
        status: { type: String, enum: ['refund_pending', 'refunded'] }, reason: String,
        actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, at: Date,
    },
    conflictAt: Date,
    lastSeenAt: Date,
    deliveries: { type: Number, default: 0 },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    lockToken: { type: String, select: false },
    lockUntil: { type: Date, select: false },
}, { timestamps: true });
schema.index({ state: 1, nextAttemptAt: 1 });
schema.index({ references: 1 });
module.exports = mongoose.model('PaymentTransaction', schema);
