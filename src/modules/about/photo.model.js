const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    image: { type: String, required: true, match: /^\/uploads\/about\/[a-f0-9-]{36}\.(jpg|png|webp)$/ },
    caption: { type: String, trim: true, required: true, maxlength: 200 },
    order: { type: Number, min: 0, max: 100000, default: 0, validate: Number.isSafeInteger },
    isVisible: { type: Boolean, default: true },
}, { timestamps: true });
module.exports = mongoose.model('AboutPhoto', schema);
