const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const Checkout = require('./checkout.model.js');
const transport = require('../../shared/mail/transport.js');
const config = require('../../shared/mail/config.js');
const privateFields = '+emailPayload +emailDeliveryKey +emailDeliveryStartedAt +emailProvider';
const retryWindow = 29 * 60000; // Brevo retains idempotency keys for 30 minutes.
const retryDelay = attempts => Math.min(3600000, 30000 * 2 ** Math.min(attempts || 1, 7));

async function freeze(mail, provider) {
    const result = Object.fromEntries(['to', 'from', 'subject', 'text', 'html', 'messageId']
        .filter(key => typeof mail[key] === 'string').map(key => [key, mail[key]]));
    let total = 0;
    result.attachments = [];
    if (provider === 'brevo') result.brevoSender = { email: process.env.BREVO_SENDER_EMAIL?.trim(),
        name: process.env.BREVO_SENDER_NAME?.trim() || 'DAT Music Center' };
    for (const file of mail.attachments || []) {
        const content = file.path ? await fs.readFile(file.path) : Buffer.from(file.content);
        total += content.length;
        if (total > 10 * 1024 * 1024) throw new Error('Attachment limit');
        result.attachments.push({ filename: file.filename, content });
    }
    return result;
}

async function deliver(orderId, buildMail) {
    const token = randomUUID(), now = new Date();
    const order = await Checkout.findOneAndUpdate({ _id: orderId, status: 'paid', emailSentAt: null,
        emailDeliveryState: { $ne: 'uncertain' },
        $or: [{ emailLockUntil: null }, { emailLockUntil: { $lt: now } }] }, {
        $set: { emailLockUntil: new Date(Date.now() + 120000), emailLockToken: token }, $inc: { emailAttempts: 1 },
    }, { returnDocument: 'after' }).select(privateFields + ' +digitalDelivery +digitalItems');
    if (!order) return;
    const owned = { _id: order._id, emailSentAt: null, emailLockToken: token };
    const unlock = { emailLockUntil: 1, emailLockToken: 1 };
    let uncertain = order.emailDeliveryState === 'sending';
    let accepted = false, attempted = false;
    try {
        if (order.$isDefault?.('emailDeliveryState') && order.emailAttempts > 1 && !order.emailDeliveryKey) {
            // Old workers had no provider deduplication key. An earlier failed
            // ACK cannot be distinguished safely from an unsent legacy email.
            await Checkout.updateOne(owned, { $set: { emailDeliveryState: 'uncertain', emailErrorCode: 'DELIVERY_LEGACY_REVIEW' }, $unset: unlock });
            return;
        }
        // SMTP has no deduplication contract. Never silently retry an ambiguous
        // send, or a Brevo send after its deduplication window has elapsed.
        if (uncertain && (order.emailProvider !== 'brevo' || !order.emailDeliveryStartedAt
            || Date.now() - order.emailDeliveryStartedAt.getTime() >= retryWindow)) {
            await Checkout.updateOne(owned, { $set: { emailDeliveryState: 'uncertain', emailErrorCode: 'DELIVERY_REVIEW_REQUIRED' }, $unset: unlock });
            return;
        }
        const provider = uncertain ? order.emailProvider : config.provider();
        const mail = order.emailPayload ? order.emailPayload.toObject() : await freeze(await buildMail(order), provider);
        const key = order.emailDeliveryKey || randomUUID();
        // Changing provider during an ambiguous send could deliver a second copy.
        if (uncertain && provider !== config.provider()) {
            await Checkout.updateOne(owned, { $set: { emailDeliveryState: 'uncertain', emailErrorCode: 'DELIVERY_PROVIDER_CHANGED' }, $unset: unlock });
            return;
        }
        const persisted = await Checkout.updateOne(owned, { $set: {
            emailPayload: mail, emailDeliveryKey: key, emailProvider: provider, emailDeliveryState: 'sending',
            emailDeliveryStartedAt: order.emailDeliveryStartedAt || new Date(),
            emailLockUntil: new Date(Date.now() + 120000),
        } });
        if (persisted.matchedCount !== 1) return; // A stale worker cannot send.
        if (uncertain && Date.now() - order.emailDeliveryStartedAt.getTime() >= retryWindow) {
            await Checkout.updateOne(owned, { $set: { emailDeliveryState: 'uncertain', emailErrorCode: 'DELIVERY_REVIEW_REQUIRED' }, $unset: unlock });
            return;
        }
        attempted = true;
        const result = await transport.send({ ...mail, idempotencyKey: key });
        accepted = true;
        await Checkout.updateOne(owned, { $set: { emailSentAt: new Date(), emailDeliveryState: 'sent',
            ...(result?.messageId ? { emailMessageId: result.messageId } : {}) },
        $unset: { ...unlock, emailPayload: 1, emailErrorCode: 1, emailNextAttemptAt: 1 } });
    } catch (error) {
        const rejected = ['EMAIL_BREVO_AUTH', 'EMAIL_BREVO_REJECTED', 'EMAIL_BREVO_RATE_LIMIT', 'EMAIL_MESSAGE_INVALID', 'EMAIL_ATTACHMENT_INVALID', 'CONFIG_MISSING', 'CONFIG_INVALID'].includes(error.code);
        uncertain ||= accepted || (attempted && !rejected);
        const code = accepted ? 'DELIVERY_ACK_PENDING' : /^EMAIL_[A-Z_]+$/.test(error.code || '') ? error.code : 'DELIVERY_RETRY';
        try {
            await Checkout.updateOne(owned, { $set: { emailDeliveryState: uncertain ? 'sending' : 'pending',
                emailErrorCode: code, emailNextAttemptAt: new Date(Date.now() + retryDelay(order.emailAttempts)) },
            $unset: { ...unlock, ...(!uncertain ? { emailDeliveryStartedAt: 1 } : {}) } });
        } catch { /* The lease expires; persisted state still prevents unsafe resend. */ }
        console.error(`Payment email pending: ${code}`);
    }
}

async function queueResend(order) {
    const version = order.emailVersion || 0, now = new Date();
    const result = await Checkout.updateOne({ _id: order._id, status: 'paid',
        $and: [
            { $or: [{ emailVersion: version }, ...(version === 0 ? [{ emailVersion: null }] : [])] },
            { $or: [{ emailLockUntil: null }, { emailLockUntil: { $lt: now } }] },
            { $or: [{ emailSentAt: null }, { emailSentAt: { $lte: new Date(Date.now() - 60000) } }] },
            { $or: [{ emailResendAt: null }, { emailResendAt: { $lte: new Date(Date.now() - 60000) } }] },
        ] }, { $inc: { emailVersion: 1 }, $set: { emailDeliveryState: 'pending', emailNextAttemptAt: now, emailResendAt: now },
        $unset: { emailSentAt: 1, emailPayload: 1, emailDeliveryKey: 1, emailDeliveryStartedAt: 1,
            emailLockToken: 1, emailLockUntil: 1,
            emailProvider: 1, emailMessageId: 1, emailErrorCode: 1 } });
    if (result.matchedCount !== 1) throw Object.assign(new Error('Email đang được xử lý. Vui lòng đợi một phút trước khi gửi lại.'), { status: 429 });
}
module.exports = { deliver, queueResend };
