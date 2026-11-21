const config = require('./config.js');
const { EmailError } = require('./errors.js');

// One provider per call. Callers retain templates, tokens, durable locks and
// retry policy. There is deliberately no automatic resend or SMTP fallback.
async function send(mail) {
    let provider;
    try {
        provider = config.validate();
        if (provider === 'brevo') return await require('./brevo.js').send(mail);
        return await sendSmtp(mail);
    } catch (error) {
        const safe = error instanceof EmailError || error instanceof config.EmailConfigurationError
            ? error : new EmailError(provider === 'brevo' ? 'EMAIL_BREVO_NETWORK' : 'EMAIL_SMTP_ERROR', provider || 'smtp', { retryable: true });
        console.error(`[email] ${JSON.stringify({ provider: provider || 'configuration', code: safe.code,
            ...(safe.providerStatus !== undefined ? { httpStatus: safe.providerStatus } : {}),
            ...(safe.retryable !== undefined ? { retryable: safe.retryable } : {}) })}`);
        throw safe;
    }
}

async function sendSmtp(mail) {
    const transport = require('nodemailer').createTransport({
        host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true',
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    });
    try { return await transport.sendMail({ ...mail, from: mail.from || process.env.SMTP_FROM }); }
    finally { transport.close?.(); }
}
module.exports = { send };
