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
    limits: { fileSize: 15 * 1024 * 1024, files: 1 },
    fileFilter(req, file, callback) {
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
}).single('tabFile');
const upload = (req, res, next) => parseUpload(req, res, error => {
    if (error?.status) res.status(error.status);
    next(error);
});
module.exports = { upload, directory };
