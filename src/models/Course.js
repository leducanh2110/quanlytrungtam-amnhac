const mongoose = require('mongoose');
const courseSchema = new mongoose.Schema({
    title: { type: String, required: true },
    description: String,
    teacherName: String,
    price: Number,
    duration: String, // ví dụ: 3 tháng
}, { timestamps: true });
module.exports = mongoose.model('Course', courseSchema);