const mongoose = require('mongoose');

const courseCodeSchema = new mongoose.Schema({
    code: {
        type: String,
        required: true,
        unique: true,
        uppercase: true
    },
    course: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
        required: true
    },
    assignedToEmail: {
        type: String,
        required: true
    },
    status: {
        type: String,
        enum: ['unused', 'used'],
        default: 'unused'
    },
    usedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    usedAt: {
        type: Date,
        default: null
    },
    purchasedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true });

courseCodeSchema.index({ code: 1 });

module.exports = mongoose.model('CourseCode', courseCodeSchema);
