const path = require('path');
const fs = require('fs/promises');
const Material = require('./model.js');
const access = require('../enrollments/access.js');

const uploads = require('../../config/paths.js').uploads;
const formats = {
    '.pdf': ['pdf', 'application/pdf'],
    '.jpg': ['image', 'image/jpeg'], '.jpeg': ['image', 'image/jpeg'],
    '.png': ['image', 'image/png'], '.webp': ['image', 'image/webp'], '.gif': ['image', 'image/gif'],
    '.mp3': ['audio', 'audio/mpeg'], '.wav': ['audio', 'audio/wav'], '.ogg': ['audio', 'audio/ogg'],
    '.flac': ['audio', 'audio/flac'], '.aac': ['audio', 'audio/aac'], '.m4a': ['audio', 'audio/mp4'],
    '.mp4': ['video', 'video/mp4'], '.webm': ['video', 'video/webm'], '.mov': ['video', 'video/quicktime'],
};
const insideUploads = file => {
    const relative = path.relative(uploads, file);
    return relative && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
};

async function resolveFile(req, res) {
    if (req.user.role === 'guest') { access.unpaid(res); return; }
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.vary('Authorization');
    const material = await Material.findById(req.params.id);
    if (!material || (material.status === 'archived' && require('../users/roles.js').isCustomer(req.user.role))) {
        res.status(404).json({ message: 'Không tìm thấy tài liệu!' }); return;
    }
    if (material.course && !await access.courseAccess(req, res, material.course)) return;
    if (typeof material.fileUrl !== 'string' || !['/uploads/', '/private/material-files/'].some(prefix => material.fileUrl.startsWith(prefix))) {
        res.status(404).json({ message: 'File không tồn tại trên server!' }); return;
    }
    const storage = require('./storage.js');
    let file;
    try { file = storage.location(material.fileUrl); } catch { res.status(404).json({ message: 'File không tồn tại trên server!' }); return; }
    const privateRoot = storage.directory;
    const inside = file => insideUploads(file) || (!!path.relative(privateRoot, file) && !path.relative(privateRoot, file).startsWith('..') && !path.isAbsolute(path.relative(privateRoot, file)));
    const format = formats[path.extname(material.fileUrl).toLowerCase()];
    if (await require('../../shared/storage/objects.js').remote(file)) return { material, file, mime: format && format[0] === material.fileType ? format[1] : null };
    try {
        file = await fs.realpath(file);
        if (!inside(file) || !(await fs.stat(file)).isFile()) {
            res.status(404).json({ message: 'File không tồn tại trên server!' }); return;
        }
    } catch (error) {
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
        res.status(404).json({ message: 'File không tồn tại trên server!' }); return;
    }
    return { material, file, mime: format && format[0] === material.fileType ? format[1] : null };
}

function sendFile(inline) {
    return async (req, res, next) => {
        try {
            const result = await resolveFile(req, res);
            if (!result) return;
            const { material, file, mime } = result;
            if (inline && !mime) {
                return res.status(415).json({ message: 'Định dạng này chưa hỗ trợ xem trực tiếp. Bạn có thể tải file về để mở.' });
            }
            res.attachment(material.originalName || path.basename(file));
            if (inline) res.set('Content-Disposition', res.get('Content-Disposition').replace(/^attachment/, 'inline'));
            res.type(mime || 'application/octet-stream');
            const objects = require('../../shared/storage/objects.js');
            if (mime?.startsWith('video/') ? await objects.video(req, res, file) : await objects.redirect(req, res, file)) return;
            res.sendFile(file, { cacheControl: false }, error => {
                if (error && !req.aborted && !res.headersSent) next(error);
            });
        } catch (error) {
            if (res.headersSent || res.destroyed) return res.destroy();
            next(error);
        }
    };
}

module.exports = { preview: sendFile(true), download: sendFile(false) };
