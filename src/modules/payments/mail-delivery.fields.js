const { Schema } = require('mongoose');

module.exports = {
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
    // Persist the exact bytes and provider key before sending.
    emailPayload: { type: new Schema({
        to: String, from: String, subject: String, text: String, html: String, messageId: String,
        brevoSender: { email: String, name: String },
        attachments: [{ filename: String, content: Buffer, _id: false }],
    }, { _id: false }), select: false },
};
