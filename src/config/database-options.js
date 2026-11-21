module.exports = uri => {
    const query = typeof uri === 'string' && uri.includes('?') ? uri.slice(uri.indexOf('?') + 1) : '';
    const configured = new Set([...new URLSearchParams(query).keys()].map(key => key.toLowerCase()));
    const defaults = { maxPoolSize: 10, minPoolSize: 0, maxConnecting: 1, connectTimeoutMS: 10000, serverSelectionTimeoutMS: 15000 };
    if (configured.has('minpoolsize')) delete defaults.maxPoolSize;
    const options = {
        ...Object.fromEntries(Object.entries(defaults).filter(([key]) => !configured.has(key.toLowerCase()))),
        // All registered models are explicitly initialized by model-indexes.js
        // before HTTP/workers start. Avoid background init() caching a network
        // failure while many models compete to open TLS connections at once.
        autoCreate: false,
        autoIndex: false,
    };
    const pool = process.env.MONGODB_MAX_POOL_SIZE?.trim();
    if (pool) {
        if (!/^\d+$/.test(pool) || Number(pool) < 1 || Number(pool) > 500) {
            throw Object.assign(new Error('MONGODB_MAX_POOL_SIZE must be an integer from 1 to 500.'), {
                code: 'CONFIG_INVALID', configNames: ['MONGODB_MAX_POOL_SIZE'],
            });
        }
        options.maxPoolSize = Number(pool);
    }
    return options;
};
