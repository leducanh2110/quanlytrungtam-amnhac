module.exports = () => {
    const missing = ['MONGODB_URI', 'JWT_SECRET'].filter(key => !process.env[key]?.trim());
    if (missing.length) throw new Error(`Missing configuration names: ${missing.join(', ')}`);
    if (process.env.APP_URL && !/^https?:$/.test(new URL(process.env.APP_URL).protocol)) throw new Error('APP_URL must use HTTP(S)');
};
