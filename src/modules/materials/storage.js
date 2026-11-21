const fs = require('fs/promises');
const path = require('path');
const fail = message => Object.assign(new Error(message), { status: 400 });
const paths = require('../../config/paths.js');
const root = () => process.env.NODE_ENV === 'test' && process.env.TEST_MATERIAL_DIR ? path.resolve(process.env.TEST_MATERIAL_DIR) : path.join(paths.private, 'material-files');
const types = {
    '.pdf': ['application/pdf'], '.jpg': ['image/jpeg'], '.jpeg': ['image/jpeg'], '.png': ['image/png'], '.webp': ['image/webp'], '.gif': ['image/gif'],
    '.mp3': ['audio/mpeg'], '.wav': ['audio/wav', 'audio/x-wav'], '.ogg': ['audio/ogg'], '.flac': ['audio/flac'], '.aac': ['audio/aac'], '.m4a': ['audio/mp4', 'audio/x-m4a'],
    '.mp4': ['video/mp4'], '.webm': ['video/webm'], '.mov': ['video/quicktime'],
};
function accepts(file) { return types[path.extname(file.originalname).toLowerCase()]?.includes(file.mimetype); }
function location(url) {
    const prefix = url?.startsWith('/private/material-files/') ? '/private/material-files/' : url?.startsWith('/uploads/') ? '/uploads/' : null;
    if (!prefix) throw fail('Đường dẫn tài liệu không hợp lệ.');
    const name = url.slice(prefix.length);
    if (!name || name !== path.basename(name) || /[\\/\x00]/.test(name) || name === '.' || name === '..') throw fail('Đường dẫn tài liệu không hợp lệ.');
    return path.join(prefix === '/uploads/' ? paths.uploads : root(), name);
}
async function validate(file) {
    if (!accepts(file)) throw fail('Chọn file PDF, ảnh, âm thanh hoặc video đúng định dạng.');
    const handle = await fs.open(file.path, 'r');
    try {
        const b = Buffer.alloc(32), { bytesRead } = await handle.read(b, 0, b.length, 0), ext = path.extname(file.originalname).toLowerCase();
        const start = b.toString('ascii', 0, 12), hex = b.toString('hex');
        const valid = bytesRead >= 4 && ({
            '.pdf': start.startsWith('%PDF-'), '.jpg': hex.startsWith('ffd8ff'), '.jpeg': hex.startsWith('ffd8ff'), '.png': hex.startsWith('89504e470d0a1a0a'),
            '.gif': start.startsWith('GIF87a') || start.startsWith('GIF89a'), '.webp': start.startsWith('RIFF') && start.slice(8) === 'WEBP',
            '.wav': start.startsWith('RIFF') && start.slice(8) === 'WAVE', '.ogg': start.startsWith('OggS'), '.flac': start.startsWith('fLaC'),
            '.mp3': start.startsWith('ID3') || (b[0] === 255 && (b[1] & 224) === 224), '.aac': b[0] === 255 && (b[1] & 246) === 240,
            '.m4a': start.slice(4, 8) === 'ftyp', '.mp4': start.slice(4, 8) === 'ftyp', '.webm': hex.startsWith('1a45dfa3'),
            '.mov': ['ftyp', 'moov', 'mdat', 'wide'].includes(start.slice(4, 8)),
        })[ext];
        if (!valid) throw fail('Nội dung file không khớp định dạng đã chọn.');
    } finally { await handle.close(); }
}
const url = file => `/private/material-files/${file.filename}`;
async function remove(fileUrl) {
    if (require('../../shared/storage/objects.js').enabled()) return;
    if (!fileUrl) return;
    const target = location(fileUrl);
    try { await fs.unlink(target); }
    catch (error) {
        if (error.code === 'ENOENT') return;
        // A persistent outbox keeps failed post-commit cleanup recoverable.
        await require('../../shared/storage/cleanup.model.js').updateOne({ fileUrl }, { $setOnInsert: { fileUrl } }, { upsert: true }).catch(() => {});
        console.error('Material cleanup deferred.');
    }
}
async function retryCleanup() {
    if (require('../../shared/storage/objects.js').enabled()) return;
    const Model = require('../../shared/storage/cleanup.model.js');
    for (const item of await Model.find().limit(20)) {
        try { await fs.unlink(location(item.fileUrl)).catch(error => { if (error.code !== 'ENOENT') throw error; }); await Model.deleteOne({ _id: item._id }); }
        catch { /* Retain the job; a later tick retries. */ }
    }
}
module.exports = { get directory() { return root(); }, accepts, types, location, validate, url, remove, retryCleanup };
