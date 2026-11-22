const Progress = require('./progress.model.js');
const Enrollment = require('../enrollments/model.js');
const Course = require('../courses/model.js');
const endpoint = require('../../shared/utils/endpoint.js');

const weekStart = () => {
    // Monday 00:00 in Vietnam, independent of the server's local timezone.
    const date = new Date(Date.now() + 7 * 3600000);
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    date.setUTCHours(0, 0, 0, 0);
    return new Date(date.getTime() - 7 * 3600000);
};
const summarize = (progress, enrollment, course) => {
    const lessons = course.lessons || [];
    const valid = new Set(lessons.map(lesson => String(lesson._id)));
    const completed = [...new Set(progress?.completedLessons || [])].filter(id => valid.has(id));
    return {
        enrollment: enrollment._id, enrollmentType: enrollment.enrollmentType, course: { _id: course._id, title: course.title },
        completedLessons: completed, totalLessons: lessons.length, completedCount: completed.length,
        percentage: lessons.length ? Math.round(completed.length / lessons.length * 100) : 0,
        completedThisWeek: (progress?.completions || []).filter(item => completed.includes(item.lessonId) && item.completedAt >= weekStart()).length,
        lastAccessedAt: progress?.lastAccessedAt, lastLessonIndex: progress?.lastLessonIndex || 0,
    };
};
const access = async (req, res) => {
    const enrollment = await Enrollment.findOne({ _id: req.params.enrollmentId, student: req.user.id });
    if (!enrollment) { res.status(404).json({ message: 'Không tìm thấy đăng ký của bạn.' }); return null; }
    if (enrollment.enrollmentType !== 'online_self_paced' || enrollment.status !== 'confirmed' || !enrollment.activatedAt) {
        res.status(403).json({ message: 'Vui lòng thanh toán và kích hoạt khóa học trước.' }); return null;
    }
    const course = await Course.findById(enrollment.course).select('title +lessons');
    if (!await require('../tuition/access.js').enrollmentAccess(req, res, enrollment)) return null;
    if (!course) { res.status(404).json({ message: 'Khóa học không còn tồn tại.' }); return null; }
    return { enrollment, course };
};
exports.getProgress = endpoint(async (req, res) => {
    const owned = await access(req, res); if (!owned) return;
    const filter = { student: req.user.id, enrollment: owned.enrollment._id };
    let progress;
    try {
        progress = await Progress.findOneAndUpdate(filter, { $setOnInsert: { ...filter, course: owned.course._id },
            $set: { lastAccessedAt: new Date() } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    } catch (error) {
        if (error.code !== 11000) throw error;
        progress = await Progress.findOne(filter);
    }
    res.json(summarize(progress, owned.enrollment, owned.course));
});
exports.getAllProgress = endpoint(async (req, res) => {
    const enrollments = await Enrollment.find({ student: req.user.id, enrollmentType: 'online_self_paced', status: 'confirmed', activatedAt: { $ne: null } })
        .populate('course', 'title +lessons').sort({ updatedAt: -1 });
    const documents = await Progress.find({ student: req.user.id });
    const byEnrollment = new Map(documents.map(doc => [String(doc.enrollment), doc]));
    const live = enrollments.some(item => require('../tuition/access.js').types.includes(item.enrollmentType));
    const debts = live ? await require('../tuition/access.js').debts(req.user.id) : [];
    const items = enrollments.filter(item => item.course && !require('../tuition/access.js').blocked(item, debts))
        .map(item => summarize(byEnrollment.get(String(item._id)), item, item.course));
    items.sort((a, b) => new Date(b.lastAccessedAt || 0) - new Date(a.lastAccessedAt || 0));
    res.json(items);
});
const mark = complete => endpoint(async (req, res) => {
    const owned = await access(req, res); if (!owned) return;
    const { enrollment, course } = owned;
    const index = course.lessons.findIndex(lesson => String(lesson._id) === req.body.lessonId);
    if (index < 0) return res.status(400).json({ message: 'Bài học không thuộc khóa học này.' });
    const filter = { student: req.user.id, enrollment: enrollment._id };
    try {
        await Progress.updateOne(filter, { $setOnInsert: { ...filter, course: course._id } }, { upsert: true });
    } catch (error) { if (error.code !== 11000) throw error; }
    const now = new Date();
    if (complete) {
        // The condition makes repeated/concurrent completion clicks idempotent.
        await Progress.updateOne({ ...filter, completedLessons: { $ne: req.body.lessonId } }, {
            $addToSet: { completedLessons: req.body.lessonId },
            $push: { completions: { lessonId: req.body.lessonId, completedAt: now } },
        });
    } else {
        await Progress.updateOne(filter, { $pull: { completedLessons: req.body.lessonId, completions: { lessonId: req.body.lessonId } } });
    }
    const progress = await Progress.findOneAndUpdate(filter, { $set: { lastAccessedAt: now, lastLessonIndex: index } }, { new: true });
    res.json(summarize(progress, enrollment, course));
});
exports.markComplete = mark(true);
exports.markIncomplete = mark(false);
