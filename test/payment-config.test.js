const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('node:child_process');
const dotenv = require('dotenv');
const { paymentConfig } = require('../src/modules/payments/service.js');
const original = { ...process.env };
afterEach(() => { process.env = { ...original }; });
const configure = () => Object.assign(process.env, {
    SEPAY_BIDV_VA: '96247TESTONLY',
    SEPAY_WEBHOOK_API_KEY: 'secret-must-never-be-displayed',
    SMTP_HOST: 'smtp.example', SMTP_FROM: 'center@example.com', APP_URL: 'http://localhost:5173',
});

test('configured SePay with missing SMTP reports email configuration rather than SePay', () => {
    configure(); process.env.SMTP_HOST = ''; process.env.SMTP_FROM = '';
    assert.throws(paymentConfig, error => {
        assert.equal(error.status, 503);
        assert.match(error.message, /SMTP_HOST, SMTP_FROM/);
        assert.doesNotMatch(error.message, /SePay|secret-must-never-be-displayed/);
        return true;
    });
});
test('missing webhook key reports its name without exposing other values', () => {
    configure(); delete process.env.SEPAY_WEBHOOK_API_KEY;
    assert.throws(paymentConfig, error => {
        assert.match(error.message, /SEPAY_WEBHOOK_API_KEY/);
        assert.doesNotMatch(error.message, /96247TESTONLY|smtp\.example/);
        return true;
    });
});
test('whitespace-only required settings are rejected', () => {
    configure(); process.env.SMTP_HOST = '   ';
    assert.throws(paymentConfig, /SMTP_HOST/);
});
test('valid configuration returns bank details without returning the webhook key', () => {
    configure(); const config = paymentConfig();
    assert.equal(config.bank, 'BIDV');
    assert.equal(Object.hasOwn(config, 'SEPAY_WEBHOOK_API_KEY'), false);
    assert.equal(JSON.stringify(config).includes(process.env.SEPAY_WEBHOOK_API_KEY), false);
});
test('checkout requires a valid official BIDV VA even when an old bank account setting exists', () => {
    configure(); process.env.SEPAY_ACCOUNT_NUMBER = 'legacy-test-fixture';
    delete process.env.SEPAY_BIDV_VA;
    assert.throws(paymentConfig, /SEPAY_BIDV_VA/);
    process.env.SEPAY_BIDV_VA = 'invalid-primary-account-fixture';
    assert.throws(paymentConfig, error => error.status === 503 && !error.message.includes(process.env.SEPAY_BIDV_VA));
});
test('env loader resolves the root .env even from the frontend directory and preserves inherited values', () => {
    const root = path.resolve(__dirname, '..');
    const loader = path.join(root, 'src/config/env.js');
    const parsed = dotenv.parse(fs.readFileSync(path.join(root, '.env')));
    const inherited = { ...process.env };
    for (const key of Object.keys(parsed)) delete inherited[key];
    inherited.PORT = '54321';
    const output = execFileSync(process.execPath, ['-e', `
        const assert = require('node:assert/strict');
        const fs = require('fs');
        const result = require(${JSON.stringify(loader)});
        assert.equal(result.error, undefined);
        for (const [key, value] of Object.entries(result.parsed)) {
            if (key !== 'PORT') assert.ok(process.env[key] === value, 'Environment value mismatch');
        }
        assert.equal(process.env.PORT, '54321');
        process.stdout.write('OK');
    `], { cwd: path.join(root, 'frontend'), env: inherited, encoding: 'utf8' });
    assert.equal(output, 'OK');
});
