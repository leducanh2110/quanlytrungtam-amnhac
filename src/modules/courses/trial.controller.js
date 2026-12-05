const trials = require('./trials.js');
const { fail } = require('../lectures/storage.js');
const endpoint = fn => async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try { await fn(req, res); }
    catch (error) {
        if (req.file) await trials.remove(req.file.filename);
        if (error.name === 'VersionError') error = fail(409, 'Khóa học vừa được cập nhật. Hãy tải lại rồi thử lại.');
        if (res.headersSent || res.destroyed) return res.destroy();
        next(error);
    }
};
exports.prepare = async (req, res, next) => {
    try { req.trialCourse = await trials.course(req.params.courseId); next(); }
    catch (error) { next(error); }
};
exports.publicMetadata = endpoint(async (req, res) => res.json(trials.metadata(await trials.course(req.params.courseId, true))));
exports.adminMetadata = endpoint(async (req, res) => res.json(trials.metadata(await trials.course(req.params.courseId), true)));
exports.upload = endpoint(async (req, res) => {
    if (!req.file) throw fail(400, 'Vui lòng chọn video học thử.');
    const title = req.body.title === undefined ? 'Video học thử' : req.body.title;
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 150) throw fail(400, 'Tên video học thử cần từ 1 đến 150 ký tự.');
    await trials.validate(req.file);
    const doc = req.trialCourse, previous = doc.trialVideo?.filename;
    doc.trialVideo = { title: title.trim(), filename: req.file.filename, originalName: req.file.originalname,
        mimeType: req.file.mimetype, size: req.file.size, updatedAt: new Date() };
    await require('../../shared/storage/objects.js').persist(req.file.path, req.file.mimetype);
    // Legacy course formats can still be stored on existing courses.
    await doc.save({ validateModifiedOnly: true }); req.file = null;
    await trials.remove(previous);
    res.json(trials.metadata(doc, true));
});
exports.remove = endpoint(async (req, res) => {
    const doc = await trials.course(req.params.courseId), previous = doc.trialVideo?.filename;
    if (previous) {
        doc.trialVideo = undefined;
        await doc.save({ validateModifiedOnly: true });
        await trials.remove(previous);
    }
    res.json({ trial: null });
});
exports.video = endpoint(async (req, res) => {
    const doc = await trials.course(req.params.courseId, true), video = doc.trialVideo;
    if (!video) throw fail(404, 'Khóa học chưa có video học thử.');
    res.set({ 'Content-Type': video.mimeType, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' });
    try {
        if (await require('../../shared/storage/objects.js').video(req, res, trials.location(video.filename))) return;
        await new Promise((resolve, reject) => res.sendFile(trials.location(video.filename), { cacheControl: false, lastModified: false, etag: false }, error => error ? reject(error) : resolve()));
    } catch (error) {
        if (error.code === 'ENOENT') throw fail(404, 'Video học thử không còn khả dụng.');
        throw error;
    }
});
