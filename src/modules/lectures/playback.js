const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../users/model.js');
const { fail } = require('./storage.js');
const cookieName = 'lecture_playback';
function key() {
    if (!process.env.JWT_SECRET) throw fail(503, 'Phiên xem video chưa được cấu hình.');
    return crypto.createHmac('sha256', process.env.JWT_SECRET).update('lecture-playback-only').digest();
}
const videoPath = (courseId, lessonId) => `/api/lectures/courses/${courseId}/lessons/${lessonId}/video`;
async function issue(req, res) {
    const user = await User.findById(req.user.id).select('authVersion');
    if (!user) throw fail(401, 'Tài khoản không còn tồn tại.');
    const token = jwt.sign({ id: req.user.id, version: user.authVersion || 0, courseId: req.params.courseId, lessonId: req.params.lessonId }, key(), { audience: 'lecture-video', expiresIn: '2h' });
    const url = videoPath(req.params.courseId, req.params.lessonId);
    res.cookie(cookieName, token, { httpOnly: true, sameSite: 'lax', secure: req.secure || req.get('x-forwarded-proto') === 'https', maxAge: 2 * 3600000, path: url });
    return url;
}
async function protect(req, res, next) {
    try {
        const decoded = jwt.verify(req.cookies?.[cookieName], key(), { audience: 'lecture-video' });
        if (decoded.courseId !== req.params.courseId || decoded.lessonId !== req.params.lessonId) throw new Error('Wrong video');
        const user = await User.findById(decoded.id).select('-password');
        if (!user || (decoded.version || 0) !== (user.authVersion || 0) || (user.emailVerificationRequired && !user.emailVerifiedAt)) throw new Error('Revoked');
        req.user = { id: String(user._id), role: await require('../users/roles.js').resolve(user) };
        next();
    } catch { res.status(401).json({ message: 'Phiên xem video đã hết hạn. Hãy mở lại bài giảng.' }); }
}
module.exports = { issue, protect, videoPath };
