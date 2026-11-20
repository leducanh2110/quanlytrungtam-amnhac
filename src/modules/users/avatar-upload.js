const multer = require('multer');
module.exports = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 },
    fileFilter(req, file, done) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
            return done(Object.assign(new Error('Avatar chỉ nhận ảnh JPG, PNG hoặc WebP.'), { status: 400 }));
        }
        done(null, true);
    },
});
