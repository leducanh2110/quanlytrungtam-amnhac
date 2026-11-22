const fs = require('node:fs/promises');
const path = require('node:path');
const { EmailError } = require('./errors.js');
const maximumAttachments = 10 * 1024 * 1024;
// Brevo's supported attachment extensions. Guitar Pro/WebP files are wrapped
// in ZIP so all purchased bytes and original filenames reach the customer.
const extensions = new Set(('xlsx xls ods docx docm doc csv pdf txt gif jpg jpeg png tif tiff rtf bmp cgm css shtml html htm zip xml ppt pptx tar ez ics mobi msg pub eps odt mp3 m4a m4v wma ogg flac wav aif aifc aiff mp4 mov avi mkv mpeg mpg wmv pkpass xlsm').split(' '));
const fail = code => new EmailError(code, 'brevo');

function recipient(value) {
    const email = typeof value === 'string' ? value : value?.address || value?.email;
    if (typeof email !== 'string' || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw fail('EMAIL_MESSAGE_INVALID');
    return { email, ...(typeof value?.name === 'string' ? { name: value.name } : {}) };
}

async function attachments(files = []) {
    if (!Array.isArray(files) || files.length > 30) throw fail('EMAIL_ATTACHMENT_INVALID');
    const result = []; let total = 0;
    try {
        for (const file of files) {
            if (typeof file.filename !== 'string' || !file.filename || /[/\\\x00-\x1f\x7f]/.test(file.filename)
                || ['.', '..', '__proto__'].includes(file.filename)) throw fail('EMAIL_ATTACHMENT_INVALID');
            let bytes;
            if (Buffer.isBuffer(file.content) || file.content instanceof Uint8Array) bytes = Buffer.from(file.content);
            else if (typeof file.content === 'string') bytes = Buffer.from(file.content, file.encoding || 'utf8');
            else if (typeof file.path === 'string' && !/^[a-z][a-z\d+.-]*:\/\//i.test(file.path)) {
                // Open a trusted internal attachment path once; no remote URL fetching.
                const handle = await fs.open(file.path, 'r');
                try {
                    const stat = await handle.stat();
                    if (!stat.isFile() || stat.size > maximumAttachments - total) throw fail('EMAIL_ATTACHMENT_INVALID');
                    bytes = await handle.readFile();
                } finally { await handle.close(); }
            } else throw fail('EMAIL_ATTACHMENT_INVALID');
            total += bytes.length;
            if (total > maximumAttachments) throw fail('EMAIL_ATTACHMENT_INVALID');
            let name = file.filename;
            if (!extensions.has(path.extname(name).slice(1).toLowerCase())) {
                bytes = Buffer.from(require('fflate').zipSync({ [name]: bytes }, { level: 0 }));
                name += '.zip';
            }
            result.push({ name, content: bytes.toString('base64') });
        }
        return result;
    } catch { throw fail('EMAIL_ATTACHMENT_INVALID'); }
}

async function send(mail) {
    if (!mail || typeof mail.subject !== 'string' || !mail.subject || (!mail.text && !mail.html)
        || (mail.text !== undefined && typeof mail.text !== 'string') || (mail.html !== undefined && typeof mail.html !== 'string')) throw fail('EMAIL_MESSAGE_INVALID');
    const to = (Array.isArray(mail.to) ? mail.to : [mail.to]).map(recipient);
    if (!to.length) throw fail('EMAIL_MESSAGE_INVALID');
    const body = {
        sender: mail.brevoSender?.email ? mail.brevoSender : { email: process.env.BREVO_SENDER_EMAIL.trim(), name: process.env.BREVO_SENDER_NAME?.trim() || 'DAT Music Center' },
        to, subject: mail.subject,
        ...(mail.text !== undefined ? { textContent: mail.text } : {}),
        ...(mail.html !== undefined ? { htmlContent: mail.html } : {}),
    };
    if (mail.attachments?.length) body.attachment = await attachments(mail.attachments);
    // Brevo assigns its own Message-ID. Retain the existing logical ID only as
    // a custom correlation header, not as a replacement for business retry locks.
    if (mail.messageId) body.headers = { 'X-Dat-Message-Id': mail.messageId };
    if (mail.idempotencyKey) {
        if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(mail.idempotencyKey)) throw fail('EMAIL_MESSAGE_INVALID');
        body.headers = { ...body.headers, idempotencyKey: mail.idempotencyKey };
    }
    let response;
    try {
        response = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
            headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': process.env.BREVO_API_KEY.trim() },
            body: JSON.stringify(body),
        });
    } catch (error) {
        throw new EmailError(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'EMAIL_BREVO_TIMEOUT' : 'EMAIL_BREVO_NETWORK', 'brevo', { retryable: true });
    }
    if (response.status !== 201) {
        if (response.status === 400 && mail.idempotencyKey) {
            // Only this documented duplicate means the same request was already
            // accepted. Other duplicate-parameter errors remain failures.
            const detail = await response.json().catch(() => null);
            if (detail?.code === 'duplicate_parameter' && /idempotency/i.test(detail.message || '')) {
                return { deduplicated: true };
            }
        }
        // Never reflect provider response bodies: they may contain recipients,
        // message content, tokens or credentials. Log only an allowlisted code.
        await response.body?.cancel().catch(() => {});
        const status = response.status;
        const code = [401, 403].includes(status) ? 'EMAIL_BREVO_AUTH' : status === 429 ? 'EMAIL_BREVO_RATE_LIMIT'
            : status >= 500 ? 'EMAIL_BREVO_UNAVAILABLE' : [400, 422].includes(status) ? 'EMAIL_BREVO_REJECTED' : 'EMAIL_BREVO_HTTP';
        throw new EmailError(code, 'brevo', { providerStatus: status, retryable: status === 429 || status >= 500 });
    }
    try {
        const result = await response.json();
        if (typeof result.messageId !== 'string' || !result.messageId) throw fail('EMAIL_BREVO_RESPONSE');
        return { messageId: result.messageId };
    } catch { throw new EmailError('EMAIL_BREVO_RESPONSE', 'brevo', { retryable: true }); }
}

module.exports = { send };
