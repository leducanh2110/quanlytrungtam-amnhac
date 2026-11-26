const mongoose = require('mongoose');
const httpsUrl = require('../../shared/utils/httpsUrl.js');
const schema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    image: { type: String, default: '', match: /^\/uploads\/tab-images\/[a-f0-9-]{36}\.(jpg|png|webp)$/ },
    category: { type: String, enum: ['tab', 'sheet'], default: 'tab' },
    price: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    active: { type: Boolean, default: true },
    tabFilename: { type: String, required: true, select: false },
    demoVideoUrl: { type: String, required: true, validate: httpsUrl, select: false },
}, { timestamps: true });
module.exports = mongoose.model('TabProduct', schema);
