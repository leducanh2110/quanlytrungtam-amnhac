const messages = {
    EMAIL_BREVO_AUTH: 'Brevo authentication or sender authorization failed. Check the API key and verified sender.',
    EMAIL_BREVO_REJECTED: 'Brevo rejected the email. Check the sender, recipients and supported message format.',
    EMAIL_BREVO_RATE_LIMIT: 'Brevo rate limit or sending quota reached. Email delivery can be retried.',
    EMAIL_BREVO_UNAVAILABLE: 'Brevo is temporarily unavailable. Email delivery can be retried.',
    EMAIL_BREVO_HTTP: 'Brevo returned an unexpected HTTP status.',
    EMAIL_BREVO_TIMEOUT: 'Brevo HTTPS request timed out. Delivery status is unknown.',
    EMAIL_BREVO_NETWORK: 'Brevo HTTPS request failed. Delivery status is unknown.',
    EMAIL_BREVO_RESPONSE: 'Brevo returned an invalid response. Delivery status is unknown.',
    EMAIL_ATTACHMENT_INVALID: 'Email attachment is unavailable, unsupported or exceeds the 10 MB combined limit.',
    EMAIL_MESSAGE_INVALID: 'Email recipient, subject or content is invalid.',
    EMAIL_SMTP_ERROR: 'SMTP email delivery failed. Check SMTP configuration and connectivity.',
};

class EmailError extends Error {
    constructor(code, provider, { providerStatus, retryable = false } = {}) {
        super(messages[code]);
        this.name = 'EmailError'; this.code = code; this.provider = provider;
        this.status = 503; this.retryable = retryable;
        if (providerStatus !== undefined) this.providerStatus = providerStatus;
    }
}

module.exports = { EmailError };
