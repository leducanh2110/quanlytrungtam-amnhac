const { errorChain, describeStartupError } = require('./startup-error.js');

function isRetryableDatabaseError(error) {
    const chain = errorChain(error);
    // Never retry away invalid certificates, credentials, URI/config errors or
    // data/index conflicts. A remote TLS internal alert is NOT a bad certificate.
    const permanent = chain.some(item => [13, 18, 85, 86, 11000, 8000, 'CONFIG_MISSING', 'CONFIG_INVALID', 'ENOTFOUND'].includes(item.code)
        || ['MongoParseError', 'MongoInvalidArgumentError'].includes(item.name)
        || /^(CERT_|ERR_TLS_CERT_|ERR_SSL_CERT_)/.test(String(item.code))
        || ['DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
            'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'].includes(item.code)
        || ['querySrv', 'queryTxt'].includes(item.syscall) && item.code === 'ECONNREFUSED');
    if (permanent) return false;
    return chain.some(item => ['ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR', 'ECONNRESET', 'ETIMEDOUT', 'ECONNREFUSED',
        'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN', 'ETIMEOUT'].includes(item.code)
        || ['MongoNetworkTimeoutError', 'MongoPoolClearedError', 'PoolClearedError', 'PoolClearedOnNetworkError'].includes(item.name));
}

async function retryDatabase(action, { stage = 'database-connect', attempts = 5,
    sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)), beforeRetry } = {}) {
    for (let attempt = 1; ; attempt++) {
        try { return await action(); }
        catch (error) {
            if (attempt >= attempts || !isRetryableDatabaseError(error)) throw error;
            const wrapper = new Error('Transient database operation failed.', { cause: error });
            wrapper.startupStage = stage;
            const delayMs = Math.min(2000, 250 * 2 ** (attempt - 1));
            console.warn(`[startup:retry] ${JSON.stringify({ ...describeStartupError(wrapper), attempt, nextAttempt: attempt + 1, delayMs })}`);
            if (beforeRetry) await beforeRetry();
            await sleep(delayMs);
        }
    }
}

module.exports = { retryDatabase, isRetryableDatabaseError };
