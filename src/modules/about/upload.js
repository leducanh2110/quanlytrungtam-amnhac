const multer = require('multer');
const { maxSize } = require('./images.js');
const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxSize, files: 1, fields: 10, fieldSize: 32 * 1024 },
    fileFilter(req, file, done) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return done(Object.assign(new Error('Chỉ nhận ảnh JPG, PNG hoặc WebP.'), { status: 400 }));
        done(null, true);
    },
}).single('image');
module.exports = (req, res, next) => {
    if (!req.is('multipart/form-data')) return next();
    parse(req, res, error => {
        if (error) return next(Object.assign(error, { status: 400, message: error.code === 'LIMIT_FILE_SIZE' ? 'Ảnh giới thiệu tối đa 5 MB.' : error.code?.startsWith('LIMIT_') ? 'Dữ liệu không hợp lệ. Mỗi mục chỉ nhận một ảnh.' : error.message }));
        next();
    });
};
