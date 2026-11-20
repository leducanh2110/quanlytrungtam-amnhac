const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    name: { type: String, trim: true, required: true, maxlength: 100 },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    specialty: { type: String, trim: true, maxlength: 160, default: '' },
    biography: { type: String, trim: true, required: true, maxlength: 4000 },
    image: { type: String, required: true, match: /^\/uploads\/about\/[a-f0-9-]{36}\.(jpg|png|webp)$/ },
    order: { type: Number, min: 0, max: 100000, default: 0, validate: Number.isSafeInteger },
    isVisible: { type: Boolean, default: true },
}, { timestamps: true });
module.exports = mongoose.model('AboutInstructor', schema);
