const mongoose = require('mongoose');

const submissionSchema = new mongoose.Schema(
    {
        // Bài tập nào
        assignment: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Assignment',
            required: [true, 'Phải thuộc một bài tập!'],
        },

        // Học viên nộp bài
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        // Nội dung bài nộp (mô tả, ghi chú)
        content: {
            type: String,
            default: '',
        },

        // Link đính kèm (video youtube luyện tập, drive...)
        attachmentLinks: [
            {
                type: String, validate: require('../../shared/utils/httpsUrl.js'),
            },
        ],

        // Thời gian nộp
        submittedAt: {
            type: Date,
            default: Date.now,
        },

        // Điểm (giảng viên chấm, 0-10)
        grade: {
            type: Number,
            min: [0, 'Điểm tối thiểu là 0!'],
            max: [10, 'Điểm tối đa là 10!'],
            default: null,
        },

        // Nhận xét từ giảng viên
        feedback: {
            type: String,
            default: '',
        },

        // Trạng thái bài nộp
        status: {
            type: String,
            enum: ['submitted', 'graded', 'late'],
            default: 'submitted',
        },
    },
    {
        timestamps: true,
    }
);

// Index: tìm nhanh bài nộp theo bài tập + học viên
submissionSchema.index({ assignment: 1, student: 1 });

module.exports = mongoose.model('Submission', submissionSchema);
