const mongoose = require('mongoose');

const assignmentSchema = new mongoose.Schema(
    {
        // Lớp được giao bài tập
        class: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Class',
            required: [true, 'Bài tập phải thuộc một lớp học!'],
        },

        // Tên bài tập: "Luyện hợp âm Am-Em-G"
        title: {
            type: String,
            required: [true, 'Tên bài tập không được trống!'],
            trim: true,
        },

        // Nội dung yêu cầu chi tiết
        description: {
            type: String,
            default: '',
        },

        // Giảng viên giao bài
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        // Hạn nộp bài
        dueDate: {
            type: Date,
            required: [true, 'Phải có hạn nộp bài!'],
        },

        // Link tài liệu đính kèm (youtube, drive, pdf online...)
        attachmentLinks: [
            {
                type: String, validate: require('../../shared/utils/httpsUrl.js'),
            },
        ],

        // Trạng thái bài tập
        status: {
            type: String,
            enum: ['active', 'closed'],
            default: 'active',
        },
    },
    {
        timestamps: true,
    }
);

// Index tìm nhanh bài tập theo lớp
assignmentSchema.index({ class: 1 });
// Index tìm nhanh theo hạn nộp
assignmentSchema.index({ dueDate: 1 });

module.exports = mongoose.model('Assignment', assignmentSchema);
