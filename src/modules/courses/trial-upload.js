const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const trials = require('./trials.js');
const { fail } = require('../lectures/storage.js');

const parse = multer({
    defParamCharset: 'utf8',
    storage: multer.diskStorage({
        destination(req, file, done) { fs.mkdir(trials.directory, { recursive: true }, error => done(error, trials.directory)); },
        filename(req, file, done) { done(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`); },
    }),
    limits: { fileSize: trials.maxSize, files: 1, fields: 1, fieldSize: 2048 },
    fileFilter(req, file, done) {
        if (trials.types[path.extname(file.originalname).toLowerCase()] !== file.mimetype) return done(fail(400, 'Chỉ nhận video MP4, WebM hoặc MOV (tối đa 500 MB).'));
        done(null, true);
    },
}).single('video');
module.exports = (req, res, next) => {
    req.setTimeout(30 * 60 * 1000);
    parse(req, res, async error => {
        if (error?.code === 'LIMIT_FILE_SIZE') error = fail(400, 'Video học thử tối đa 500 MB.');
        else if (error instanceof multer.MulterError) error = fail(400, 'Chỉ tải một video và tên video học thử trong mỗi lần lưu.');
        if (req.aborted || error) {
            if (req.file) await trials.remove(req.file.filename);
            if (req.aborted) return;
        }
        next(error);
    });
};
