const stages = new Set(['configuration', 'application', 'database-connect', 'course-slugs', 'workers', 'http-listen', 'shutdown',
    ...['AboutInstructor', 'AboutPhoto', 'AboutSettings', 'Assignment', 'Attendance', 'Category', 'ChatConversation', 'ChatMessage',
        'Checkout', 'Class', 'Consultation', 'Contact', 'Coupon', 'Course', 'Enrollment', 'LearningPath', 'Material', 'MonthlyFee',
        'Progress', 'StorageCleanup', 'Submission', 'TabProduct', 'Tuition', 'User'].map(name => `indexes:${name}`)]);
const configNames = new Set(['MONGODB_URI', 'JWT_SECRET', 'APP_URL', 'MONGODB_DNS_SERVERS', 'MONGODB_MAX_POOL_SIZE', 'TRUST_PROXY_HOPS',
    'FILE_STORAGE', 'B2_KEY_ID', 'B2_APPLICATION_KEY', 'B2_BUCKET_NAME', 'B2_REGION', 'B2_ENDPOINT']);
const errorNames = new Set(['Error', 'TypeError', 'RangeError', 'MongoServerError', 'MongoParseError', 'MongoAPIError',
    'MongoInvalidArgumentError', 'MongoServerSelectionError', 'MongooseServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError']);
const codes = new Set([13, 18, 85, 86, 11000, 8000, 'CONFIG_MISSING', 'CONFIG_INVALID', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED',
    'ETIMEOUT', 'ETIMEDOUT', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EADDRINUSE', 'EACCES', 'EADDRNOTAVAIL', 'ERR_SOCKET_BAD_PORT',
    'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'ERR_TLS_CERT_ALTNAME_INVALID', 'ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR']);
const hints = {
    configuration: 'Check the named environment variables. Values are intentionally omitted.',
    'database-uri': 'Check MONGODB_URI syntax and percent-encode special characters in database credentials.',
    'database-dns': 'Atlas SRV/TXT lookup failed. Check network DNS; MONGODB_DNS_SERVERS can explicitly select working DNS servers.',
    'database-authentication': 'Check the Atlas database user, password encoding and authentication database (authSource).',
    'database-authorization': 'The database user lacks permissions for this operation. Check its role on the intended database.',
    'database-tls': 'Inspect the TLS code: a remote internal alert may be transient; certificate/hostname validation failures are not. Check network and CA settings; keep certificate validation enabled.',
    'database-duplicate-index': 'Existing records conflict with a unique index. Inspect a backup; no records are deleted automatically.',
    'database-index-conflict': 'An existing index has incompatible keys/options. Review indexes before changing them.',
    'database-network': 'Check Atlas Network Access, cluster availability and outbound connectivity. This error alone does not prove an IP restriction.',
    'http-listen': 'Check PORT, port availability and process permissions.',
    unexpected: 'Check the reported startup stage. Raw error messages and stacks are intentionally omitted.',
};

async function startupStep(stage, action) {
    try { return await action(); }
    catch (cause) {
        const error = new Error('Backend startup failed.', { cause });
        error.startupStage = stage;
        throw error;
    }
}

function errorChain(root) {
    const queue = [root], result = [], seen = new Set();
    while (queue.length && result.length < 64) {
        const error = queue.shift();
        if (!error || typeof error !== 'object' || seen.has(error)) continue;
        seen.add(error); result.push(error);
        queue.push(error.cause, error.reason);
        if (error.servers instanceof Map) {
            for (const server of error.servers.values()) {
                queue.push(server?.error);
                if (queue.length >= 64) break;
            }
        }
    }
    return result;
}

function category(error) {
    const message = typeof error.message === 'string' ? error.message : '';
    if (error.code === 'CONFIG_MISSING' || error.code === 'CONFIG_INVALID') return 'configuration';
    if (error.name === 'MongoParseError' || error.name === 'MongoInvalidArgumentError') return 'database-uri';
    if (error.code === 18 || /authentication failed|bad auth|auth failed/i.test(message)) return 'database-authentication';
    if (['querySrv', 'queryTxt'].includes(error.syscall) || /querySrv|queryTxt/.test(message)
        || ['ENOTFOUND', 'EAI_AGAIN', 'ETIMEOUT'].includes(error.code)) return 'database-dns';
    if (/^(CERT_|ERR_TLS_|ERR_SSL_)/.test(String(error.code)) || ['DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN',
        'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'].includes(error.code)
        || /certificate|TLS handshake|SSL routines/i.test(message)) return 'database-tls';
    if (error.code === 13) return 'database-authorization';
    if (error.code === 11000) return 'database-duplicate-index';
    if ([85, 86].includes(error.code)) return 'database-index-conflict';
    if (['EADDRINUSE', 'EACCES', 'EADDRNOTAVAIL', 'ERR_SOCKET_BAD_PORT'].includes(error.code)) return 'http-listen';
    if (['ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH'].includes(error.code)) return 'database-network';
    return null;
}

function describeStartupError(error) {
    const chain = errorChain(error);
    // Prefer specific nested DNS/TLS/auth errors over the outer selection timeout.
    const diagnosed = chain.find(item => category(item));
    const fallback = chain.find(item => ['MongoServerSelectionError', 'MongooseServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError'].includes(item.name));
    const reason = diagnosed || fallback || error || {};
    const kind = diagnosed ? category(diagnosed) : fallback ? 'database-network' : 'unexpected';
    const coded = chain.find(item => category(item) === kind && codes.has(item.code));
    const variables = [...new Set(chain.flatMap(item => Array.isArray(item.configNames) ? item.configNames.filter(name => configNames.has(name)) : []))];
    const report = {
        stage: chain.find(item => stages.has(item.startupStage))?.startupStage || 'startup',
        category: kind, error: errorNames.has(reason.name) ? reason.name : 'Error',
        ...(coded ? { code: coded.code } : {}),
        ...(variables.length ? { variables } : {}), hint: hints[kind],
    };
    return report;
}

function logStartupError(error) {
    const report = describeStartupError(error);
    // Allowlist output only: never serialize an Error, message, stack, URI,
    // topology/server addresses, keyValue or arbitrary configuration values.
    console.error(`[startup] ${JSON.stringify(report)}`);
    return report;
}

module.exports = { startupStep, logStartupError, describeStartupError, errorChain };
