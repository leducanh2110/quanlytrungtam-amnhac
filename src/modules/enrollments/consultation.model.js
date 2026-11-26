const mongoose = require('mongoose');
const schema = new mongoose.Schema({
    enrollment: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment', required: true, unique: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    status: { type: String, enum: ['new', 'advising', 'assigned'], default: 'new' },
    messages: [{
        sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        role: { type: String, enum: ['guest', 'student', 'admin'], required: true },
        text: { type: String, required: true, maxlength: 2000 },
        sentAt: { type: Date, default: Date.now },
    }],
}, { timestamps: true });
module.exports = mongoose.model('Consultation', schema);
