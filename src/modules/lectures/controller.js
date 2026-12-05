const mongoose = require('mongoose');
const Enrollment = require('../enrollments/model.js');
const L = require('./storage.js');
const playback = require('./playback.js');
// Content edits should validate the edited paths even when the course stores legacy formats.
const saveContent = doc => doc.save({ validateModifiedOnly: true });
const endpoint = fn => async (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    try { await fn(req, res); }
    catch (error) {
        if (req.file) await L.remove(req.file.filename);
        if (error.name === 'VersionError') error = L.fail(409, 'Nội dung vừa được cập nhật ở nơi khác. Hãy tải lại rồi thử lại.');
        if (res.headersSent || res.destroyed) return res.destroy();
        next(error);
    }
};
const title = value => {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 150) throw L.fail(400, 'Tên cần từ 1 đến 150 ký tự.');
    return value.trim();
};
exports.prepareUpload = async (req, res, next) => {
    try {
        req.lectureCourse = await L.course(req.params.courseId, true);
        if (req.params.chapterId) L.chapter(req.lectureCourse, req.params.chapterId);
        if (req.params.lessonId) L.lesson(req.lectureCourse, req.params.lessonId);
        next();
    } catch (error) { next(error); }
};
exports.adminContent = endpoint(async (req, res) => res.json(L.outline(await L.course(req.params.courseId, true))));
exports.mine = endpoint(async (req, res) => {
    const docs = await Enrollment.find({ student: req.user.id, enrollmentType: 'online_self_paced', status: 'confirmed' })
        .populate('course', 'title duration').sort({ createdAt: -1 });
    res.json(docs.filter(item => item.course).map(item => ({ enrollmentId: item._id, course: item.course,
        canStudy: item.status === 'confirmed' && !!item.activatedAt, activatedAt: item.activatedAt })));
});
exports.content = endpoint(async (req, res) => {
    const enrollment = await L.enrollment(req.user, req.params.courseId);
    const course = await L.course(req.params.courseId);
    res.json({ ...L.outline(course), enrollmentId: enrollment?._id });
});
exports.addChapter = endpoint(async (req, res) => {
    const doc = await L.course(req.params.courseId, true);
    if ((doc.chapters || []).length >= 100) throw L.fail(400, 'Mỗi khóa học tối đa 100 chương.');
    doc.chapters.push({ title: title(req.body.title) }); await saveContent(doc); res.status(201).json(L.outline(doc));
});
exports.renameChapter = endpoint(async (req, res) => {
    const doc = await L.course(req.params.courseId, true);
    L.chapter(doc, req.params.chapterId).title = title(req.body.title); await saveContent(doc); res.json(L.outline(doc));
});
exports.deleteChapter = endpoint(async (req, res) => {
    const doc = await L.course(req.params.courseId, true); L.chapter(doc, req.params.chapterId);
    if (doc.lessons.some(item => String(item.chapterId) === req.params.chapterId)) throw L.fail(409, 'Chương còn bài giảng. Hãy chuyển hoặc xóa bài giảng trước.');
    doc.chapters = doc.chapters.filter(item => String(item._id) !== req.params.chapterId); await saveContent(doc); res.json(L.outline(doc));
});
const fileData = file => ({ filename: file.filename, originalName: file.originalname, mimeType: file.mimetype, size: file.size });
exports.uploadLesson = endpoint(async (req, res) => {
    if (!req.file) throw L.fail(400, 'Vui lòng chọn video bài giảng.');
    const doc = req.lectureCourse;
    if (doc.lessons.length >= 2000) throw L.fail(400, 'Mỗi khóa học tối đa 2000 bài giảng.');
    doc.lessons.push({ _id: new mongoose.Types.ObjectId(), title: title(req.body.title), chapterId: req.params.chapterId, videoFile: fileData(req.file) });
    await require('../../shared/storage/objects.js').persist(req.file.path, req.file.mimetype);
    await saveContent(doc); req.file = null; res.status(201).json(L.outline(doc));
});
exports.updateLesson = endpoint(async (req, res) => {
    const doc = await L.course(req.params.courseId, true), lesson = L.lesson(doc, req.params.lessonId);
    lesson.title = title(req.body.title); L.chapter(doc, req.body.chapterId); lesson.chapterId = req.body.chapterId;
    await saveContent(doc); res.json(L.outline(doc));
});
exports.replaceVideo = endpoint(async (req, res) => {
    if (!req.file) throw L.fail(400, 'Vui lòng chọn video thay thế.');
    const doc = req.lectureCourse, lesson = L.lesson(doc, req.params.lessonId), previous = lesson.videoFile?.filename;
    lesson.videoFile = fileData(req.file); lesson.videoUrl = undefined;
    await require('../../shared/storage/objects.js').persist(req.file.path, req.file.mimetype);
    await saveContent(doc); req.file = null; await L.remove(previous); res.json(L.outline(doc));
});
exports.deleteLesson = endpoint(async (req, res) => {
    const doc = await L.course(req.params.courseId, true), lesson = L.lesson(doc, req.params.lessonId), filename = lesson.videoFile?.filename;
    doc.lessons = doc.lessons.filter(item => String(item._id) !== req.params.lessonId);
    await saveContent(doc); await L.remove(filename); res.json(L.outline(doc));
});
exports.move = type => endpoint(async (req, res) => {
    if (!['up', 'down'].includes(req.body.direction)) throw L.fail(400, 'Hướng sắp xếp không hợp lệ.');
    const doc = await L.course(req.params.courseId, true);
    const item = type === 'chapters' ? L.chapter(doc, req.params.chapterId) : L.lesson(doc, req.params.lessonId);
    const items = type === 'chapters' ? [...doc.chapters] : [...doc.lessons];
    const positions = items.map((value, index) => ({ value, index })).filter(({ value }) => type === 'chapters' || String(value.chapterId) === String(item.chapterId));
    const from = positions.findIndex(({ value }) => String(value._id) === String(item._id)), to = from + (req.body.direction === 'up' ? -1 : 1);
    if (positions[to]) {
        const a = positions[from].index, b = positions[to].index;
        [items[a], items[b]] = [items[b], items[a]]; doc[type] = items; await saveContent(doc);
    }
    res.json(L.outline(doc));
});
exports.playback = endpoint(async (req, res) => {
    await L.enrollment(req.user, req.params.courseId);
    const lesson = L.lesson(await L.course(req.params.courseId), req.params.lessonId);
    if (!lesson.videoFile) throw L.fail(404, 'Bài giảng chưa có video tải lên.');
    res.json({ url: await playback.issue(req, res), expiresIn: 7200 });
});
exports.video = endpoint(async (req, res) => {
    await L.enrollment(req.user, req.params.courseId);
    const lesson = L.lesson(await L.course(req.params.courseId), req.params.lessonId);
    if (!lesson.videoFile) throw L.fail(404, 'Video không còn khả dụng.');
    const file = L.location(lesson.videoFile.filename);
    res.set({ 'Content-Type': lesson.videoFile.mimeType, 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline', Vary: 'Cookie' });
    if (await require('../../shared/storage/objects.js').video(req, res, file)) return;
    await new Promise((resolve, reject) => res.sendFile(file, { cacheControl: false }, error => error ? reject(error) : resolve()));
});
