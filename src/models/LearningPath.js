const mongoose = require('mongoose');

const topicSchema = new mongoose.Schema({
    // Tuần thứ mấy (1, 2, 3...)
    weekNumber: {
        type: Number,
        required: [true, 'Phải có số tuần!'],
        min: [1, 'Tuần bắt đầu từ 1!'],
    },

    // Tên chủ đề: "Các hợp âm cơ bản"
    title: {
        type: String,
        required: [true, 'Tên chủ đề không được trống!'],
        trim: true,
    },

    // Mô tả chi tiết nội dung buổi học
    description: {
        type: String,
        default: '',
    },

    // Mục tiêu buổi học
    // VD: ["Biết đánh 4 hợp âm cơ bản", "Chuyển hợp âm mượt"]
    objectives: [
        {
            type: String,
        },
    ],

    // Link tài liệu, video youtube...
    // VD: ["https://youtube.com/...", "https://drive.google.com/..."]
    resources: [
        {
            type: String,
        },
    ],
});

const learningPathSchema = new mongoose.Schema(
    {
        // Khóa học mà lộ trình này thuộc về
        course: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            required: [true, 'Lộ trình phải thuộc một khóa học!'],
        },

        // Tên lộ trình, VD: "Lộ trình Guitar Đệm Hát 3 tháng"
        title: {
            type: String,
            required: [true, 'Tên lộ trình không được trống!'],
            trim: true,
        },

        // Mô tả tổng quan lộ trình
        description: {
            type: String,
            default: '',
        },

        // Người tạo lộ trình (admin hoặc giảng viên)
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        // Danh sách chủ đề theo tuần
        topics: [topicSchema],
    },
    {
        timestamps: true,
    }
);

// Index giúp query nhanh theo khóa học
learningPathSchema.index({ course: 1 });

module.exports = mongoose.model('LearningPath', learningPathSchema);
