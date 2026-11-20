const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    guestHash: { type: String, select: false },
    guestName: { type: String, maxlength: 100 },
    guestEmail: { type: String, maxlength: 254 },
    adminReadId: mongoose.Schema.Types.ObjectId,
    participantReadId: mongoose.Schema.Types.ObjectId,
}, { timestamps: true });
schema.index({ user: 1 }, { unique: true, partialFilterExpression: { user: { $type: 'objectId' } } });
schema.index({ guestHash: 1 }, { unique: true, partialFilterExpression: { guestHash: { $type: 'string' } } });
module.exports = mongoose.model('ChatConversation', schema);
