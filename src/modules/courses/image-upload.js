const multer = require('multer');
const { maxSize } = require('./images.js');

const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxSize, files: 1, fields: 12, fieldSize: 1024 * 1024 },
    fileFilter(req, file, done) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
            return done(Object.assign(new Error('Ảnh khóa học chỉ nhận JPG, PNG hoặc WebP.'), { status: 400 }));
        }
        done(null, true);
    },
}).single('image');

module.exports = (req, res, next) => {
    // JSON updates used by the existing lesson editor remain supported.
    if (!req.is('multipart/form-data')) return next();
    parse(req, res, error => {
        if (error) {
            const message = error.code === 'LIMIT_FILE_SIZE' ? 'Ảnh khóa học tối đa 5 MB.'
                : error.code?.startsWith('LIMIT_') ? 'Dữ liệu tải lên không hợp lệ. Chỉ chọn một ảnh khóa học.' : error.message;
            return next(Object.assign(error, { status: 400, message }));
        }
        try {
            for (const field of ['onlineFormats', 'lessons']) {
                if (typeof req.body[field] === 'string') req.body[field] = JSON.parse(req.body[field]);
            }
        } catch {
            return res.status(400).json({ message: 'Hình thức học hoặc nội dung bài học không hợp lệ.' });
        }
        next();
    });
};
