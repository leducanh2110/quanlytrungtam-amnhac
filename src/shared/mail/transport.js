// Shared SMTP boundary. Callers own templates, durable locks and retry policy.
// No connection is opened until send() is explicitly called.
async function send(mail) {
    if (!process.env.SMTP_HOST || !process.env.SMTP_FROM || !process.env.APP_URL) throw new Error('SMTP configuration missing');
    const transport = require('nodemailer').createTransport({
        host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true',
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    });
    try { return await transport.sendMail(mail); }
    finally { transport.close?.(); }
}
module.exports = { send };
