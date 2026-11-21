const invalid = (code, configNames, message) => Object.assign(new Error(message), { code, configNames });
module.exports = () => {
    require('./proxy.js')();
    require('../shared/storage/objects.js').validate();
    const missing = ['MONGODB_URI', 'JWT_SECRET'].filter(key => !process.env[key]?.trim());
    if (missing.length) throw invalid('CONFIG_MISSING', missing, `Missing configuration names: ${missing.join(', ')}`);
    if (process.env.APP_URL) {
        let valid;
        try { valid = /^https?:$/.test(new URL(process.env.APP_URL).protocol); } catch { valid = false; }
        if (!valid) throw invalid('CONFIG_INVALID', ['APP_URL'], 'APP_URL must be a valid HTTP(S) URL.');
    }
};
