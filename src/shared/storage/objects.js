const path = require('node:path');
const fs = require('node:fs');
const paths = require('../../config/paths.js');
const failure = () => Object.assign(new Error('File storage temporarily unavailable.'), { status: 503 });
const missingObject = error => error.name !== 'NoSuchBucket'
    && (error.$metadata?.httpStatusCode === 404 || ['NoSuchKey', 'NotFound'].includes(error.name));
const configError = names => Object.assign(new Error('Invalid storage configuration names: ' + names.join(', ')), { code: 'CONFIG_INVALID', configNames: names });
function enabled() {
    const mode = process.env.FILE_STORAGE || (process.env.NODE_ENV === 'production' ? 'b2' : 'local');
    if (!['local', 'b2'].includes(mode)) throw configError(['FILE_STORAGE']);
    return mode === 'b2';
}
function validate() {
    if (!enabled()) return;
    const keys = ['B2_KEY_ID', 'B2_APPLICATION_KEY', 'B2_BUCKET_NAME', 'B2_REGION', 'B2_ENDPOINT'];
    const missing = keys.filter(key => !process.env[key]?.trim());
    if (missing.length) throw Object.assign(new Error('Missing storage configuration names: ' + missing.join(', ')), { code: 'CONFIG_MISSING', configNames: missing });
    let url;
    try { url = new URL(process.env.B2_ENDPOINT); } catch { throw configError(['B2_ENDPOINT']); }
    if (url.protocol !== 'https:' || url.hostname !== `s3.${process.env.B2_REGION}.backblazeb2.com` || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw configError(['B2_ENDPOINT', 'B2_REGION']);
}
let sharedClient, configuration;
const metadata = new Map(), pendingHeads = new Map();
function close() {
    sharedClient?.destroy(); sharedClient = undefined; configuration = undefined;
    metadata.clear(); pendingHeads.clear();
}
function client() {
    validate();
    const current = JSON.stringify(['B2_ENDPOINT', 'B2_REGION', 'B2_BUCKET_NAME', 'B2_KEY_ID', 'B2_APPLICATION_KEY'].map(name => process.env[name]));
    if (sharedClient && configuration === current) return sharedClient;
    close();
    const { S3Client } = require('@aws-sdk/client-s3');
    sharedClient = new S3Client({ endpoint: process.env.B2_ENDPOINT, region: process.env.B2_REGION, forcePathStyle: true,
        credentials: { accessKeyId: process.env.B2_KEY_ID, secretAccessKey: process.env.B2_APPLICATION_KEY },
        requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED', maxAttempts: 3 });
    configuration = current;
    return sharedClient;
}
function key(file) {
    const target = path.resolve(file);
    const relative = path.relative(paths.root, target).split(path.sep).join('/');
    if (!/^(uploads|private)\//.test(relative) || relative.split('/').some(part => !part || part === '.' || part === '..') || relative.includes('\\')) throw failure();
    if (!/^(uploads\/(avatars|about|course-images|tab-images)\/|private\/(course-videos|course-trials|tab-files|material-files)\/)/.test(relative)
        && !/^uploads\/[^/]+$/.test(relative)) throw failure();
    return relative;
}
async function send(command, options) {
    const connection = client();
    try { return await connection.send(command, options); }
    catch (error) {
        if (missingObject(error)) return null;
        throw failure();
    }
}
async function put(file, body, size, mime) {
    if (!enabled()) return;
    const { PutObjectCommand } = require('@aws-sdk/client-s3');
    const objectKey = key(file);
    metadata.delete(objectKey); pendingHeads.delete(objectKey);
    try {
        const result = await send(new PutObjectCommand({ Bucket: process.env.B2_BUCKET_NAME, Key: objectKey, Body: body,
            ContentLength: size, ContentType: mime || 'application/octet-stream' }));
        if (!result) throw failure();
    } finally { metadata.delete(objectKey); pendingHeads.delete(objectKey); }
}
async function persist(file, mime) {
    if (!enabled()) return;
    // Called only for the new, generated Multer file after content validation.
    key(file);
    const stat = await fs.promises.stat(file);
    const handle = await fs.promises.open(file, 'r');
    const body = handle.createReadStream({ autoClose: false });
    body.on('error', () => {}); // send() reports upload errors; cancellation may emit later.
    try { await put(file, body, stat.size, mime); }
    finally { body.destroy(); await handle.close(); await fs.promises.unlink(file).catch(() => {}); }
}
async function remote(file) {
    if (!enabled()) return null;
    const { HeadObjectCommand } = require('@aws-sdk/client-s3');
    client(); // Validate settings and clear metadata when the configuration changes.
    const objectKey = key(file);
    const command = new HeadObjectCommand({ Bucket: process.env.B2_BUCKET_NAME, Key: objectKey });
    // Only public images use the bounded cache. Paid files, authorization and
    // signed URLs are always checked/generated for the current request.
    if (!/^uploads\/(avatars|about|course-images|tab-images)\//.test(objectKey)) return send(command);
    const cached = metadata.get(objectKey);
    if (cached?.until > Date.now()) return cached.value;
    metadata.delete(objectKey);
    if (pendingHeads.has(objectKey)) return pendingHeads.get(objectKey);
    if (pendingHeads.size >= 256) return send(command);
    const pending = send(command).then(value => {
        if (value && pendingHeads.get(objectKey) === pending) {
            if (metadata.size >= 256) metadata.delete(metadata.keys().next().value);
            metadata.set(objectKey, { value, until: Date.now() + 60000 });
        }
        return value;
    }).finally(() => { if (pendingHeads.get(objectKey) === pending) pendingHeads.delete(objectKey); });
    pendingHeads.set(objectKey, pending);
    return pending;
}
async function exists(file) { return enabled() ? !!await remote(file) || fs.existsSync(file) : fs.existsSync(file); }
// Only generated, already-public images may be read for cacheable derivatives.
// This is intentionally separate from paid files and their signed downloads.
async function imageBytes(file) {
    if (!/^uploads\/(avatars|about|course-images|tab-images)\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(key(file))) throw failure();
    const max = 10 * 1024 * 1024;
    if (enabled()) {
        const { GetObjectCommand } = require('@aws-sdk/client-s3');
        const result = await send(new GetObjectCommand({ Bucket: process.env.B2_BUCKET_NAME, Key: key(file) }),
            { abortSignal: AbortSignal.timeout(15000) });
        if (result) {
            try {
                if (result.ContentLength > max) throw failure();
                const chunks = []; let length = 0;
                for await (const chunk of result.Body) {
                    length += chunk.length;
                    if (length > max) throw failure();
                    chunks.push(Buffer.from(chunk));
                }
                return Buffer.concat(chunks, length);
            } catch { throw failure(); } finally { result.Body?.destroy?.(); }
        }
    }
    try {
        const info = await fs.promises.stat(file);
        if (!info.isFile() || info.size > max) throw failure();
        return await fs.promises.readFile(file);
    } catch (error) { if (error.code === 'ENOENT') return null; throw failure(); }
}
async function signed(file, disposition, mime) {
    const { GetObjectCommand } = require('@aws-sdk/client-s3');
    const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
    const connection = client();
    try { return await getSignedUrl(connection, new GetObjectCommand({ Bucket: process.env.B2_BUCKET_NAME, Key: key(file), ResponseCacheControl: 'private, no-store',
        ...(disposition ? { ResponseContentDisposition: disposition } : {}), ...(mime ? { ResponseContentType: mime } : {}),
    }), { expiresIn: 60 }); } catch { throw failure(); }
}
async function redirect(req, res, file) {
    if (!await remote(file)) return false;
    const url = await signed(file, res.get('Content-Disposition'), res.get('Content-Type'));
    // These responses contain short-lived capabilities and must not be cached.
    res.removeHeader('Content-Disposition'); res.removeHeader('Content-Type');
    res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }); res.redirect(307, url); return true;
}
async function stream(req, res, file) {
    if (!enabled()) return false;
    // Keep the original authorized URL for every seek/range request. A video
    // player must not get stuck on an expired redirect halfway through a lesson.
    const connection = client();
    try {
        const { GetObjectCommand } = require('@aws-sdk/client-s3');
        const result = await connection.send(new GetObjectCommand({ Bucket: process.env.B2_BUCKET_NAME, Key: key(file),
            ...(req.headers?.range ? { Range: req.headers.range } : {}),
        }));
        res.set({ 'Cache-Control': 'private, no-store', 'Accept-Ranges': 'bytes' });
        if (result.ContentLength !== undefined) res.set('Content-Length', String(result.ContentLength));
        if (result.ContentRange) { res.status(206); res.set('Content-Range', result.ContentRange); }
        if (req.method === 'HEAD') { result.Body.destroy(); res.end(); }
        else await require('node:stream/promises').pipeline(result.Body, res);
        return true;
    } catch (error) {
        if (missingObject(error)) return false;
        if (error.$metadata?.httpStatusCode === 416) throw Object.assign(new Error('Invalid byte range.'), { status: 416 });
        throw failure();
    }
}
async function attachment(file, filename, budget) {
    const info = await remote(file);
    if (!info) {
        const stat = fs.statSync(file);
        return { size: stat.size, attachment: stat.size <= budget ? { filename, path: file } : null };
    }
    if (!Number.isSafeInteger(info.ContentLength) || info.ContentLength < 0) throw failure();
    if (info.ContentLength > budget) return { size: info.ContentLength, attachment: null };
    // Bound memory by the existing combined 10 MB email attachment budget.
    const connection = client();
    try {
        const { GetObjectCommand } = require('@aws-sdk/client-s3');
        const result = await connection.send(new GetObjectCommand({ Bucket: process.env.B2_BUCKET_NAME, Key: key(file) }));
        const bytes = await result.Body.transformToByteArray();
        if (bytes.length > budget) throw failure();
        return { size: bytes.length, attachment: { filename, content: Buffer.from(bytes) } };
    } catch { throw failure(); }
}
module.exports = { enabled, validate, key, put, persist, remote, exists, imageBytes, signed, redirect, stream, video: stream, attachment, close };
