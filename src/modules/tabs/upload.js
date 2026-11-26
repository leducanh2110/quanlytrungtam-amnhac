const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const directory = path.join(require('../../config/paths.js').private, 'tab-files');
const parseUpload = multer({
    storage: multer.diskStorage({
        destination(req, file, callback) {
            fs.mkdirSync(directory, { recursive: true }); callback(null, directory);
        },
        filename(req, file, callback) { callback(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`); },
    }),
    limits: { fileSize: 15 * 1024 * 1024, files: 2, fields: 8, fieldSize: 1024 * 1024 },
    fileFilter(req, file, callback) {
        if (file.fieldname === 'image') {
            if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return callback(Object.assign(new Error('Ảnh sản phẩm chỉ nhận JPG, PNG hoặc WebP.'), { status: 400 }));
            return callback(null, true);
        }
        const allowed = { '.pdf': ['application/pdf'], '.png': ['image/png'], '.jpg': ['image/jpeg'], '.jpeg': ['image/jpeg'],
            '.gp': ['application/octet-stream', 'application/x-guitar-pro'],
            '.gp3': ['application/octet-stream', 'application/x-guitar-pro'],
            '.gp4': ['application/octet-stream', 'application/x-guitar-pro'],
            '.gp5': ['application/octet-stream', 'application/x-guitar-pro'],
            '.gpx': ['application/octet-stream', 'application/x-guitar-pro'] };
        if (!allowed[path.extname(file.originalname).toLowerCase()]?.includes(file.mimetype)) {
            const error = new Error('Chỉ nhận PDF, ảnh JPG/PNG hoặc file Guitar Pro.'); error.status = 400; return callback(error);
        }
        callback(null, true);
    },
}).fields([{ name: 'tabFile', maxCount: 1 }, { name: 'image', maxCount: 1 }]);
const upload = (req, res, next) => parseUpload(req, res, error => {
    req.file = req.files?.tabFile?.[0];
    req.imageFile = req.files?.image?.[0];
    if (!error && req.imageFile?.size > require('./images.js').maxSize) error = Object.assign(new Error('Ảnh sản phẩm tối đa 5 MB.'), { status: 400 });
    if (!error) return next();
    const failed = Object.values(req.files || {}).flat();
    Promise.all(failed.map(file => fs.promises.unlink(file.path).catch(() => {}))).then(() => {
        if (error.code?.startsWith('LIMIT_')) error.message = 'Tệp tải lên vượt giới hạn: tài liệu tối đa 15 MB, ảnh tối đa 5 MB, mỗi loại một tệp.';
        error.status = 400; next(error);
    });
});
module.exports = { upload, directory };
