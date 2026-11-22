const mongoose = require('mongoose');
module.exports = mongoose.model('PaymentReconciliation', new mongoose.Schema({
    _id: String, lastAttemptAt: Date, lastSuccessAt: Date, errorCode: String,
    initialWindowStart: Date, lastTransactionId: String,
    lockToken: { type: String, select: false }, lockUntil: { type: Date, select: false }, nextRunAt: Date,
}));
