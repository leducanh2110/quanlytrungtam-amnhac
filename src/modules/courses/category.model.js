const mongoose = require('mongoose');
const slugify = require('../../shared/utils/slugify.js');

const categorySchema = new mongoose.Schema({
    name: { type: String, required: true, unique: true, trim: true, minlength: 2, maxlength: 100 },
    slug: { type: String, required: true, unique: true },
    description: { type: String, trim: true, default: '', maxlength: 2000 },
    order: { type: Number, default: 0, validate: Number.isSafeInteger },
}, { timestamps: true });

categorySchema.pre('validate', function () {
    if (this.isModified('name')) this.slug = slugify(this.name);
});

module.exports = mongoose.model('Category', categorySchema);
