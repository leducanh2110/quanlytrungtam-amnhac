const crypto = require('crypto');
const User = require('../users/model.js');
const hash = token => crypto.createHash('sha256').update(token).digest('hex');

const issue = async (user, purpose) => {
    if (!process.env.SMTP_HOST || !process.env.SMTP_FROM || !process.env.APP_URL) throw new Error('Auth email is not configured');
    const base = new URL(process.env.APP_URL);
    if (!['http:', 'https:'].includes(base.protocol)) throw new Error('APP_URL must use HTTP or HTTPS');
    const verify = purpose === 'verification';
    const prefix = verify ? 'verification' : 'reset';
    const token = crypto.randomBytes(32).toString('hex');
    const digest = hash(token);
    const sentAt = new Date(), minutes = verify ? 1440 : 30;
    const claimed = await User.findOneAndUpdate({ _id: user._id,
        ...(verify ? { emailVerificationRequired: true, emailVerifiedAt: null } : {}),
        $or: [{ [`${prefix}SentAt`]: null }, { [`${prefix}SentAt`]: { $lte: new Date(Date.now() - 60000) } }],
    }, { $set: { [`${prefix}TokenHash`]: digest, [`${prefix}ExpiresAt`]: new Date(Date.now() + minutes * 60000), [`${prefix}SentAt`]: sentAt } });
    if (!claimed) return false;
    const link = new URL(verify ? '/verify-email' : '/reset-password', base);
    link.hash = new URLSearchParams({ token }).toString();
    try {
        await require('../../shared/mail/transport.js').send({ from: process.env.SMTP_FROM, to: user.email,
            subject: verify ? 'Xác thực email tài khoản DAT music center' : 'Đặt lại mật khẩu DAT music center',
            text: `${verify ? 'Xác nhận email để bắt đầu sử dụng tài khoản' : 'Bạn vừa yêu cầu đặt lại mật khẩu'} tại DAT music center.\n\n${link.href}\n\nLiên kết dùng một lần, hết hạn sau ${verify ? '24 giờ' : '30 phút'}. Nếu không phải bạn yêu cầu, hãy bỏ qua email này.`,
        });
        return true;
    } catch (error) {
        await User.updateOne({ _id: user._id, [`${prefix}TokenHash`]: digest }, { $unset: {
            [`${prefix}TokenHash`]: 1, [`${prefix}ExpiresAt`]: 1, [`${prefix}SentAt`]: 1,
        } });
        throw error;
    }
};
module.exports = { hash, issue };
