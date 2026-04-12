const multer = require('multer');
const path = require('path');

// ================================================================
// CẤU HÌNH MULTER — Upload file tài liệu
// ================================================================

// Nơi lưu file
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, path.join(__dirname, '../../uploads'));
    },
    filename: function (req, file, cb) {
        // Tạo tên file unique: timestamp_originalname
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        cb(null, uniqueSuffix + ext);
    },
});

// Kiểm tra loại file được phép upload
const fileFilter = (req, file, cb) => {
    // Các loại MIME được phép
    const allowedMimes = [
        // PDF
        'application/pdf',
        // Ảnh (sheet nhạc scan)
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/gif',
        // Audio (file nhạc, backing track)
        'audio/mpeg',        // mp3
        'audio/wav',
        'audio/ogg',
        'audio/flac',
        'audio/aac',
        'audio/mp4',         // m4a
        'audio/x-m4a',
        // Video
        'video/mp4',
        'video/webm',
        'video/quicktime',   // mov
    ];

    if (allowedMimes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error(`Loại file không được hỗ trợ: ${file.mimetype}. Chỉ chấp nhận PDF, ảnh, audio và video!`), false);
    }
};

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 50 * 1024 * 1024, // Giới hạn 50MB
    },
});

module.exports = upload;
