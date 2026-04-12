const mongoose = require('mongoose');

const materialSchema = new mongoose.Schema(
    {
        // Tên tài liệu: "Bảng hợp âm cơ bản", "Bài Sungha Jung - River Flows In You"
        title: {
            type: String,
            required: [true, 'Tên tài liệu không được trống!'],
            trim: true,
        },

        // Mô tả chi tiết
        description: {
            type: String,
            default: '',
        },

        // Đường dẫn file trên server (do multer lưu)
        fileUrl: {
            type: String,
            required: [true, 'Phải có file đính kèm!'],
        },

        // Tên file gốc khi upload
        originalName: {
            type: String,
            default: '',
        },

        // Loại file
        fileType: {
            type: String,
            enum: ['pdf', 'audio', 'video', 'image', 'other'],
            default: 'other',
        },

        // Kích thước file (bytes)
        fileSize: {
            type: Number,
            default: 0,
        },

        // Danh mục tài liệu
        category: {
            type: String,
            enum: [
                'sheet_nhac',      // Sheet nhạc (PDF, ảnh)
                'file_nhac',       // File nhạc (mp3, wav...)
                'video_huong_dan', // Video hướng dẫn
                'tai_lieu_ly_thuyet', // Tài liệu lý thuyết
                'backing_track',   // Backing track để luyện tập
                'khac',            // Khác
            ],
            default: 'khac',
        },

        // Khóa học liên quan (không bắt buộc)
        course: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            default: null,
        },

        // Người upload
        uploadedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        // Tags để tìm kiếm nhanh
        // VD: ["fingerstyle", "cơ bản", "hợp âm"]
        tags: [
            {
                type: String,
                trim: true,
            },
        ],

        // Trạng thái: active = hiển thị, archived = ẩn
        status: {
            type: String,
            enum: ['active', 'archived'],
            default: 'active',
        },
    },
    {
        timestamps: true,
    }
);

// Index tìm nhanh theo category, course, tags
materialSchema.index({ category: 1 });
materialSchema.index({ course: 1 });
materialSchema.index({ tags: 1 });
// Index full-text search theo title
materialSchema.index({ title: 'text', description: 'text' });

module.exports = mongoose.model('Material', materialSchema);
