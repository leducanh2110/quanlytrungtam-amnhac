const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    name: { type: String, trim: true, maxlength: 100, default: '' },
    email: { type: String, required: true, trim: true, maxlength: 254 },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
    status: { type: String, enum: ['new', 'processing', 'closed'], default: 'new' },
}, { timestamps: true });
schema.index({ status: 1, createdAt: -1 });
module.exports = mongoose.model('Contact', schema);
