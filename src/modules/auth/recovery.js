const User = require('../users/model.js');
const bcrypt = require('bcryptjs');
const email = require('./email.js');
const endpoint = require('../../shared/utils/endpoint.js');
const message = 'Nếu email đủ điều kiện, hệ thống sẽ gửi hướng dẫn. Vui lòng kiểm tra hộp thư và Spam; chờ ít nhất 60 giây trước khi gửi lại.';

const requestEmail = purpose => endpoint(async (req, res) => {
    const user = await User.findOne({ email: req.body.email });
    if (user && (purpose !== 'verification' || (user.emailVerificationRequired && !user.emailVerifiedAt))) {
        try { await email.issue(user, purpose); }
        catch { console.error('Auth email delivery failed; user may retry.'); }
    }
    res.json({ message });
});
exports.forgotPassword = requestEmail('reset');
exports.resendVerification = requestEmail('verification');
exports.verifyEmail = endpoint(async (req, res) => {
    const user = await User.findOneAndUpdate({ verificationTokenHash: email.hash(req.body.token),
        verificationExpiresAt: { $gt: new Date() }, emailVerificationRequired: true, emailVerifiedAt: null,
    }, { $set: { emailVerifiedAt: new Date() }, $unset: { verificationTokenHash: 1, verificationExpiresAt: 1, verificationSentAt: 1 } });
    if (!user) return res.status(400).json({ message: 'Liên kết xác thực không hợp lệ, đã dùng hoặc đã hết hạn. Vui lòng yêu cầu gửi lại.' });
    res.json({ message: 'Xác thực email thành công. Bạn có thể đăng nhập.' });
});
exports.resetPassword = endpoint(async (req, res) => {
    // Hash explicitly: findOneAndUpdate does not run the model's pre-save hook.
    const password = await bcrypt.hash(req.body.password, 10);
    const user = await User.findOneAndUpdate({ resetTokenHash: email.hash(req.body.token), resetExpiresAt: { $gt: new Date() } },
        { $set: { password }, $inc: { authVersion: 1 }, $unset: { resetTokenHash: 1, resetExpiresAt: 1, resetSentAt: 1 } });
    if (!user) return res.status(400).json({ message: 'Liên kết đặt lại mật khẩu không hợp lệ, đã dùng hoặc đã hết hạn.' });
    res.json({ message: 'Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới.' });
});
