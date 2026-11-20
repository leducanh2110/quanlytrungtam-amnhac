const mongoose = require('mongoose');

const schema = new mongoose.Schema({
    _id: { type: String, default: 'main', enum: ['main'] },
    headline: { type: String, trim: true, required: true, maxlength: 160, default: 'Một nơi để bắt đầu. Một hành trình để tiến bộ.' },
    introduction: { type: String, trim: true, maxlength: 6000, default: 'Từ hợp âm đầu tiên đến bài hát bạn yêu. Tìm một cách học phù hợp, dành thời gian cho âm nhạc và tiến bộ mỗi ngày.' },
    teamTitle: { type: String, trim: true, required: true, maxlength: 120, default: 'Đội ngũ giảng viên' },
    teamIntroduction: { type: String, trim: true, maxlength: 3000, default: '' },
}, { timestamps: true });
module.exports = mongoose.model('AboutSettings', schema);
