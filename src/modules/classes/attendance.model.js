const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
    {
        // Lớp học nào được điểm danh
        class: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Class',
            required: [true, 'Phải thuộc một lớp học!'],
        },

        // Ngày điểm danh
        date: {
            type: Date,
            required: [true, 'Phải có ngày điểm danh!'],
        },

        // Người thực hiện điểm danh (giảng viên hoặc admin)
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },

        // Ghi chú cho buổi học hôm đó
        // Ví dụ: "Hôm nay học bài Em Của Ngày Hôm Qua - Suni"
        sessionNote: {
            type: String,
            default: '',
        },

        // Mảng điểm danh — mỗi phần tử là 1 học viên
        records: [
            {
                // Học viên được điểm danh
                student: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'User',
                    required: true,
                },

                // Trạng thái: có mặt / vắng / đi trễ
                status: {
                    type: String,
                    enum: ['present', 'absent', 'late'],
                    default: 'absent',
                },

                // Ghi chú riêng cho học viên đó
                // Ví dụ: "Đi trễ 15 phút", "Có phép"
                note: {
                    type: String,
                    default: '',
                },
            },
        ],
    },
    {
        timestamps: true,
    }
);

// Index giúp query nhanh hơn khi tìm theo lớp + ngày
attendanceSchema.index({ class: 1, date: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);