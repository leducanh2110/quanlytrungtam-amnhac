const mongoose = require('mongoose');
module.exports = mongoose.model('StorageCleanup', new mongoose.Schema({ fileUrl: { type: String, required: true, unique: true } }, { timestamps: true }));
