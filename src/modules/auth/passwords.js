const User = require('../users/model.js');
const bcrypt = require('bcryptjs');
const fail = (status, message) => Object.assign(new Error(message), { status });
function validate(value) {
    if (typeof value !== 'string' || value.length < 6 || value.length > 128 || !/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) throw fail(400, 'Mật khẩu cần 6–128 ký tự, có chữ và số.');
}
function apply(user, value) {
    validate(value);
    user.password = value;
    if (typeof user.$inc === 'function') user.$inc('authVersion', 1);
    else user.authVersion = (user.authVersion || 0) + 1;
    user.resetTokenHash = undefined; user.resetExpiresAt = undefined; user.resetSentAt = undefined;
}
async function verify(value, hash) {
    if (typeof value !== 'string' || value.length > 128) return { valid: false, legacy: false };
    if (await bcrypt.compare(value, hash)) return { valid: true, legacy: false };
    // Older deployments encoded the request before hashing. Migrate only after
    // successful authentication, never rewrite existing hashes in bulk.
    const encoded = value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;').replace(/\//g, '&#x2F;');
    return encoded !== value && await bcrypt.compare(encoded, hash) ? { valid: true, legacy: true } : { valid: false, legacy: false };
}
async function change(req, res, next) {
    try {
        const { currentPassword, newPassword } = req.body; validate(newPassword);
        if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > 128) throw fail(400, 'Vui lòng nhập mật khẩu hiện tại.');
        if (currentPassword === newPassword) throw fail(400, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
        const user = await User.findById(req.user.id).select('+password');
        if (!user) throw fail(404, 'Không tìm thấy tài khoản.');
        if (!(await verify(currentPassword, user.password)).valid) throw fail(401, 'Mật khẩu hiện tại không đúng.');
        apply(user, newPassword); await user.save();
        res.json({ message: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.', sessionRevoked: true });
    } catch (error) { next(error); }
}
module.exports = { validate, apply, change, verify };
