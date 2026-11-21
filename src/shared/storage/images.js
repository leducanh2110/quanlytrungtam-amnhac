const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');

// The directory name is supplied by application code, never by a request.
module.exports = function imageStorage(folder, label) {
    if (!/^[a-z-]+$/.test(folder)) throw new Error('Invalid image directory');
    const directory = path.join(require('../../config/paths.js').uploads, folder);
    const prefix = `/uploads/${folder}/`;
    const managedImage = new RegExp(`^/uploads/${folder}/[a-f0-9-]{36}\\.(jpg|png|webp)$`);
    const maxSize = 5 * 1024 * 1024;
    async function save(file) {
        const buffer = file.buffer;
        if (buffer.length > maxSize) throw Object.assign(new Error(`${label} tối đa 5 MB.`), { status: 400 });
        let extension;
        if (file.mimetype === 'image/png' && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) extension = 'png';
        if (file.mimetype === 'image/jpeg' && buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) extension = 'jpg';
        if (file.mimetype === 'image/webp' && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') extension = 'webp';
        if (!extension) throw Object.assign(new Error('Nội dung tệp không phải ảnh JPG, PNG hoặc WebP hợp lệ.'), { status: 400 });
        const filename = `${randomUUID()}.${extension}`;
        if (require('./objects.js').enabled()) {
            await require('./objects.js').put(path.join(directory, filename), buffer, buffer.length, file.mimetype);
            return prefix + filename;
        }
        await fs.mkdir(directory, { recursive: true });
        const location = path.join(directory, filename);
        try { await fs.writeFile(location, buffer, { flag: 'wx' }); }
        catch (error) { if (error.code !== 'EEXIST') await fs.unlink(location).catch(() => {}); throw error; }
        return prefix + filename;
    }
    async function remove(image) {
        if (require('./objects.js').enabled()) return; // Retain existing objects/files.
        if (typeof image !== 'string' || !managedImage.test(image)) return;
        const location = path.resolve(directory, path.basename(image));
        if (path.dirname(location) !== directory) return;
        try { await fs.unlink(location); }
        catch (error) { if (error.code !== 'ENOENT') console.warn(`Không thể dọn ${label.toLowerCase()}:`, path.basename(location)); }
    }
    return { save, remove, maxSize, directory };
};
