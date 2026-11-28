const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const store = require('./objects.js');
const paths = require('../../config/paths.js');
// One decoder at a time and bounded caches protect Render Free's memory/CPU.
sharp.cache({ memory: 8, files: 0, items: 32 });
sharp.concurrency(1);
const pattern = /^\/(avatars|about|course-images|tab-images)\/([a-f0-9-]{36}\.(?:jpg|png|webp))$/;
const widths = [320, 640, 960, 1280, 1600];
const cache = new Map(), pending = new Map();
const budget = 24 * 1024 * 1024;
let bytes = 0;
// Overlap two source downloads, while still decoding just one image at a time.
const limited = limiter(2), decode = limiter(1);
function clear() { cache.clear(); bytes = 0; }
function forget(key) {
    const item = cache.get(key);
    if (item) { bytes -= item.value.length; cache.delete(key); }
}
function cached(key) {
    const item = cache.get(key);
    if (!item) return;
    cache.delete(key); bytes -= item.value.length;
    if (item.until <= Date.now()) return;
    cache.set(key, item); bytes += item.value.length;
    return item.value;
}
function remember(key, value) {
    const previous = cache.get(key);
    if (previous) { bytes -= previous.value.length; cache.delete(key); }
    if (value.length > budget) return;
    while (bytes + value.length > budget || cache.size >= 96) {
        const oldest = cache.keys().next().value;
        bytes -= cache.get(oldest).value.length; cache.delete(oldest);
    }
    cache.set(key, { value, until: Date.now() + 600000 }); bytes += value.length;
}
function coalesce(key, work) {
    const value = cached(key);
    if (value) return Promise.resolve(value);
    if (pending.has(key)) return pending.get(key);
    const request = Promise.resolve().then(work).then(result => { if (result) remember(key, result); return result; })
        .finally(() => pending.delete(key));
    pending.set(key, request); return request;
}
function limiter(max) {
    let active = 0;
    const queue = [];
    return async work => {
        if (active >= max) {
            if (queue.length >= 12) throw Object.assign(new Error('Image processing busy.'), { status: 503 });
            await new Promise(resolve => queue.push(resolve));
        } else active++;
        try { return await work(); }
        finally { const next = queue.shift(); if (next) next(); else active--; }
    };
}
async function middleware(req, res, next) {
    if (!['GET', 'HEAD'].includes(req.method) || !pattern.test(req.path) || res.locals.privateMaterial
        || (req.query.w === undefined && req.query.format === undefined)) return next();
    const width = Number(req.query.w || 960);
    if (!widths.includes(width) || (req.query.format !== undefined && req.query.format !== 'webp')) {
        res.set('Cache-Control', 'private, no-store');
        return res.status(400).json({ code: 'INVALID_IMAGE_SIZE', message: 'Kích thước ảnh không hợp lệ.' });
    }
    const file = path.join(paths.uploads, req.path);
    // Configuration identity contains no credentials; caches cannot cross buckets.
    let identity;
    try {
        identity = `${store.enabled()}:${process.env.B2_ENDPOINT || ''}:${process.env.B2_BUCKET_NAME || ''}:${file}`;
        const output = await coalesce(`${identity}:${width}:webp-v1`, () => limited(async () => {
            const original = await coalesce(identity, () => store.imageBytes(file));
            if (!original) return null;
            return decode(() => sharp(original, { limitInputPixels: 40000000, animated: false, failOn: 'error' })
                .rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 78, effort: 3 }).toBuffer());
        }));
        if (res.destroyed) return;
        if (!output) {
            res.set('Cache-Control', 'private, no-store');
            return res.status(404).json({ code: 'FILE_NOT_FOUND', message: 'Không tìm thấy ảnh.' });
        }
        res.set({ 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'public, max-age=86400, immutable',
            'CDN-Cache-Control': 'public, s-maxage=604800, stale-while-revalidate=86400',
            'Vercel-CDN-Cache-Control': 'public, s-maxage=604800, stale-while-revalidate=86400',
            ETag: `"${crypto.createHash('sha256').update(output).digest('base64url')}"` });
        if (req.fresh) return res.status(304).end();
        res.set('Content-Length', String(output.length));
        if (req.method === 'HEAD') return res.end();
        res.send(output);
    } catch (error) {
        if (identity) forget(identity);
        if (res.destroyed) return;
        // Invalid/unavailable images may be retried via the original URL by the
        // client. Never cache errors or disclose B2 paths/provider credentials.
        res.set('Cache-Control', 'private, no-store');
        res.status(error.status === 503 ? 503 : 422).json({ code: 'IMAGE_UNAVAILABLE', message: 'Chưa thể tối ưu ảnh. Vui lòng thử lại.' });
    }
}
module.exports = { middleware, clear };
