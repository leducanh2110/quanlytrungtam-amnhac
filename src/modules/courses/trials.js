const fs = require('fs/promises');
const path = require('path');
const Course = require('./model.js');
const { isPublicCourse } = require('./catalog.js');
const { fail } = require('../lectures/storage.js');
const recoverUploadName = require('../../shared/utils/upload-name.js');

const directory = path.join(require('../../config/paths.js').private, 'course-trials');
const maxSize = 500 * 1024 * 1024;
const types = { '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };
function location(filename) {
    if (typeof filename !== 'string' || !/^[a-f0-9-]{36}\.(mp4|webm|mov)$/.test(filename)) throw fail(404, 'Video học thử không còn khả dụng.');
    return path.join(directory, filename);
}
async function remove(filename) {
    if (require('../../shared/storage/objects.js').enabled()) return;
    if (!filename) return;
    await fs.unlink(location(filename)).catch(error => { if (error.code !== 'ENOENT') console.error('Không thể dọn video học thử:', error.code); });
}
async function course(id, publicOnly = false) {
    const doc = await Course.findById(id).select('+trialVideo');
    if (!doc || (publicOnly && !isPublicCourse(doc))) throw fail(404, 'Không tìm thấy khóa học.');
    return doc;
}
function metadata(doc, admin = false) {
    const video = doc.trialVideo;
    if (!video) return { trial: null };
    return { trial: {
        title: video.title,
        url: `/api/lectures/courses/${doc._id}/trial/video?v=${new Date(video.updatedAt).getTime()}`,
        updatedAt: video.updatedAt,
        ...(admin ? { originalName: recoverUploadName(video.originalName), size: video.size } : {}),
    } };
}
async function validate(file) {
    const handle = await fs.open(location(file.filename), 'r');
    try {
        const bytes = Buffer.alloc(32);
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
        const valid = file.mimetype === 'video/webm'
            ? bytesRead >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
            : bytesRead >= 12 && (bytes.toString('ascii', 4, 8) === 'ftyp'
                || (file.mimetype === 'video/quicktime' && ['moov', 'mdat', 'wide'].includes(bytes.toString('ascii', 4, 8))));
        if (!valid) throw fail(400, 'Nội dung file không phải video MP4, WebM hoặc MOV hợp lệ.');
    } finally { await handle.close(); }
}
module.exports = { directory, maxSize, types, location, remove, course, metadata, validate };
