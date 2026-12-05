const Course = require('../courses/model.js');
const Enrollment = require('../enrollments/model.js');
const path = require('path');
const fs = require('fs/promises');
const recoverUploadName = require('../../shared/utils/upload-name.js');
const directory = path.join(require('../../config/paths.js').private, 'course-videos');
const fail = (status, message) => Object.assign(new Error(message), { status });

async function course(id, admin = false) {
    const doc = await Course.findById(id).select('+lessons +chapters');
    if (!doc) throw fail(404, 'Không tìm thấy khóa học.');
    if (admin && !doc.onlineFormats?.includes('self_paced')) throw fail(400, 'Chọn khóa học hỗ trợ tự học qua video.');
    return doc;
}
async function enrollment(user, courseId) {
    if (user.role === 'admin') return null;
    if (user.role !== 'student') throw fail(403, 'Chỉ học viên của khóa tự học được xem bài giảng.');
    const doc = await Enrollment.findOne({ student: user.id, course: courseId, enrollmentType: 'online_self_paced', status: 'confirmed', activatedAt: { $ne: null } });
    if (!doc) throw fail(403, 'Bạn cần thanh toán và kích hoạt đúng khóa tự học trước khi xem bài giảng.');
    return doc;
}
function lesson(doc, id) {
    const item = doc.lessons.find(item => String(item._id) === String(id));
    if (!item) throw fail(404, 'Bài giảng không thuộc khóa học này.');
    return item;
}
function chapter(doc, id) {
    const item = (doc.chapters || []).find(item => String(item._id) === String(id));
    if (!item) throw fail(404, 'Chương không thuộc khóa học này.');
    return item;
}
const publicLesson = item => ({ _id: item._id, title: item.title, chapterId: item.chapterId || null,
    videoUrl: item.videoFile ? undefined : item.videoUrl, hasUploadedVideo: !!item.videoFile,
    originalName: recoverUploadName(item.videoFile?.originalName), fileSize: item.videoFile?.size, resources: item.resources || [] });
function outline(doc) {
    const chapters = (doc.chapters || []).map(item => ({ _id: item._id, title: item.title,
        lessons: doc.lessons.filter(lesson => String(lesson.chapterId) === String(item._id)).map(publicLesson) }));
    const known = new Set(chapters.map(item => String(item._id)));
    const legacy = (doc.lessons || []).filter(item => !known.has(String(item.chapterId))).map(publicLesson);
    if (legacy.length) chapters.unshift({ _id: 'legacy', title: 'Bài giảng chưa phân chương', lessons: legacy });
    return { _id: doc._id, title: doc.title, chapters, totalLessons: (doc.lessons || []).length };
}
function location(filename) {
    if (typeof filename !== 'string' || !/^[a-f0-9-]{36}\.(mp4|webm|mov)$/.test(filename)) throw fail(404, 'Video không còn khả dụng.');
    return path.join(directory, filename);
}
async function remove(filename) {
    if (require('../../shared/storage/objects.js').enabled()) return;
    if (!filename) return;
    await fs.unlink(location(filename)).catch(error => { if (error.code !== 'ENOENT') console.error('Không thể dọn video bài giảng:', error.code); });
}
module.exports = { directory, fail, course, chapter, lesson, enrollment, outline, publicLesson, location, remove };
