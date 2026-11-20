const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    enrollment: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    completedLessons: { type: [String], default: [] },
    completions: [{ lessonId: String, completedAt: Date, _id: false }],
    lastAccessedAt: Date,
    lastLessonIndex: { type: Number, default: 0, min: 0 },
}, { timestamps: true });
schema.index({ student: 1, enrollment: 1 }, { unique: true });
module.exports = mongoose.model('Progress', schema);
