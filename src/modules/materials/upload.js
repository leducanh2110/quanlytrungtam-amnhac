const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const storage = require('./storage.js');
module.exports = multer({
 storage: multer.diskStorage({
  destination(req, file, done) { fs.mkdir(storage.directory, { recursive: true }, error => done(error, storage.directory)); },
  filename(req, file, done) { done(null, randomUUID() + path.extname(file.originalname).toLowerCase()); },
 }),
 limits: { fileSize: 50 * 1024 * 1024, files: 1, fields: 12, fieldSize: 65536 },
 fileFilter(req, file, done) { done(storage.accepts(file) ? null : Object.assign(new Error('Định dạng file không được hỗ trợ.'), { status: 400 }), !!storage.accepts(file)); },
});
