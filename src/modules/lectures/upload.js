const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { directory, remove } = require('./storage.js');
const extensions = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };
const parse = multer({
    defParamCharset: 'utf8',
    storage: multer.diskStorage({
        destination(req, file, done) { fs.mkdir(directory, { recursive: true }, error => done(error, directory)); },
        filename(req, file, done) { done(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`); },
    }),
    limits: { fileSize: 500 * 1024 * 1024, files: 1, fields: 3, fieldSize: 2048 },
    fileFilter(req, file, done) {
        if (extensions[path.extname(file.originalname).toLowerCase()] !== file.mimetype) {
            return done(Object.assign(new Error('Chỉ nhận video MP4, WebM hoặc MOV (tối đa 500 MB).'), { status: 400 }));
        }
        done(null, true);
    },
}).single('video');
module.exports = (req, res, next) => {
    req.setTimeout(30 * 60 * 1000);
    parse(req, res, error => {
        if (error?.code === 'LIMIT_FILE_SIZE') error = Object.assign(new Error('Video tối đa 500 MB.'), { status: 400 });
        if (req.aborted) { if (req.file) remove(req.file.filename); return; }
        next(error);
    });
};
