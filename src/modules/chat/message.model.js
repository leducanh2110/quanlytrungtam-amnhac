const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatConversation', required: true },
    senderKey: { type: String, required: true, select: false },
    clientId: { type: String, required: true },
    authorType: { type: String, enum: ['admin', 'participant'], required: true },
    senderName: { type: String, required: true },
    text: { type: String, required: true, maxlength: 4000 },
    editedAt: Date,
    recalledAt: Date,
    sentAt: { type: Date, default: Date.now },
});
schema.index({ conversation: 1, _id: -1 });
schema.index({ conversation: 1, senderKey: 1, clientId: 1 }, { unique: true });
module.exports = mongoose.model('ChatMessage', schema);
