const mongoose = require('mongoose');
const httpsUrl = require('../../shared/utils/httpsUrl.js');

const classSchema = new mongoose.Schema(
    {
        // Tên lớp, ví dụ: "Lớp Guitar Đệm Hát - T2T4 18h"
        name: {
            type: String,
            required: [true, 'Tên lớp không được để trống!'],
            trim: true,
        },
        mode: { type: String, enum: ['offline', 'online'], default: 'offline' },
        meetingUrl: { type: String, default: '', select: false, validate: httpsUrl },

        // Khóa học mà lớp này thuộc về
        course: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Course',
            required: [true, 'Lớp học phải thuộc một khóa học!'],
        },

        // Giảng viên phụ trách lớp (admin có thể gán sau)
        teacher: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },

        // Danh sách học viên trong lớp
        students: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
            },
        ],

        // Lịch học — mỗi buổi là 1 object
        // Ví dụ: [{ day: "Monday", time: "18:00", room: "Phòng A" }]
        schedule: [
            {
                day: {
                    type: String,
                    enum: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
                },
                time: String,   // "18:00"
                room: String,   // "Phòng A"
            },
        ],

        // Sĩ số tối đa của lớp
        maxStudents: {
            type: Number,
            default: 10,
            min: [1, 'Sĩ số tối thiểu là 1!'],
            validate: Number.isSafeInteger,
        },

        // Trạng thái lớp học
        status: {
            type: String,
            enum: ['upcoming', 'active', 'finished'],
            default: 'upcoming',
        },

        // Ghi chú thêm
        note: {
            type: String,
            default: '',
        },
    },
    {
        timestamps: true, // tự động tạo createdAt và updatedAt
    }
);

module.exports = mongoose.model('Class', classSchema);
