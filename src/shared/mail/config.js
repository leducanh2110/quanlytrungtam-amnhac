class EmailConfigurationError extends Error {
    constructor(code, configNames) {
        super(`Email configuration: ${configNames.join(', ')}.`);
        this.code = code; this.configNames = configNames; this.status = 503;
    }
}
const invalid = (code, configNames) => new EmailConfigurationError(code, configNames);

function provider() {
    const value = process.env.EMAIL_PROVIDER?.trim() || (process.env.NODE_ENV === 'production' ? 'brevo' : 'smtp');
    if (!['brevo', 'smtp'].includes(value)) throw invalid('CONFIG_INVALID', ['EMAIL_PROVIDER']);
    return value;
}

function requiredNames() {
    return provider() === 'brevo' ? ['BREVO_API_KEY', 'BREVO_SENDER_EMAIL'] : ['SMTP_HOST', 'SMTP_FROM'];
}

function validate() {
    const selected = provider();
    const missing = [...requiredNames(), 'APP_URL'].filter(name => !process.env[name]?.trim());
    if (missing.length) throw invalid('CONFIG_MISSING', missing);
    if (selected === 'brevo' && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(process.env.BREVO_SENDER_EMAIL.trim())) {
        throw invalid('CONFIG_INVALID', ['BREVO_SENDER_EMAIL']);
    }
    let url;
    try { url = new URL(process.env.APP_URL); } catch { throw invalid('CONFIG_INVALID', ['APP_URL']); }
    if (!['http:', 'https:'].includes(url.protocol)) throw invalid('CONFIG_INVALID', ['APP_URL']);
    return selected;
}

module.exports = { provider, requiredNames, validate, EmailConfigurationError };
