const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const original = { ...process.env };
const uri = 'mongodb+srv://fixture-user:fixture-password@cluster.example.test/fixture';
const tlsAlert = () => Object.assign(new Error('SSL routines: tlsv1 alert internal error fixture-password'), {
    name: 'MongoNetworkError', cause: Object.assign(new Error('TLS alert'), { code: 'ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR' }),
});
beforeEach(() => {
    Object.assign(process.env, { NODE_ENV: 'test', MONGODB_URI: uri, JWT_SECRET: 'fixture', MONGODB_DNS_SERVERS: '', MONGODB_MAX_POOL_SIZE: '' });
    mock.method(console, 'log', () => {}); mock.method(console, 'warn', () => {});
});
afterEach(() => { mock.restoreAll(); process.env = { ...original }; });

test('connection recovers from a transient TLS alert, creates a fresh pool and keeps certificate validation', async () => {
    let attempts = 0, disconnects = 0;
    mock.method(mongoose, 'disconnect', async () => { disconnects++; });
    mock.method(mongoose, 'connect', async (value, options) => {
        assert.equal(value, uri);
        assert.equal(options.tlsInsecure, undefined); assert.equal(options.tlsAllowInvalidCertificates, undefined);
        assert.equal(options.tlsAllowInvalidHostnames, undefined);
        assert.equal(options.autoCreate, false); assert.equal(options.autoIndex, false);
        assert.equal(options.maxConnecting, 1); assert.ok(options.maxPoolSize > 0);
        if (++attempts === 1) throw tlsAlert();
        return mongoose;
    });
    await require('../src/config/db.js')();
    assert.equal(attempts, 2); assert.equal(disconnects, 1);
});

test('connection settings respect operator pool/timeouts in URI and support localhost without forcing TLS', async () => {
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/fixture?maxPoolSize=25&maxConnecting=3&serverSelectionTimeoutMS=4000';
    mock.method(mongoose, 'connect', async (value, options) => {
        assert.equal(value, process.env.MONGODB_URI);
        for (const key of ['maxPoolSize', 'maxConnecting', 'serverSelectionTimeoutMS', 'tls', 'family', 'secureProtocol']) {
            assert.equal(Object.hasOwn(options, key), false);
        }
        assert.equal(options.autoIndex, false);
        return mongoose;
    });
    await require('../src/config/db.js')();
});

test('a local pool override limits additional TLS handshakes without changing URI or production defaults', () => {
    const options = require('../src/config/database-options.js');
    assert.equal(options(uri).maxPoolSize, 10);
    process.env.MONGODB_MAX_POOL_SIZE = '1';
    assert.equal(options(uri).maxPoolSize, 1);
    assert.equal(options(uri).maxConnecting, 1);
    assert.equal(options(uri).tlsInsecure, undefined);
    process.env.MONGODB_MAX_POOL_SIZE = 'private-invalid-value';
    assert.throws(() => options(uri), error => {
        assert.deepEqual(error.configNames, ['MONGODB_MAX_POOL_SIZE']);
        assert.equal(error.message.includes(process.env.MONGODB_MAX_POOL_SIZE), false);
        return true;
    });
});

test('TLS validation, authentication and unique-index errors fail immediately rather than being retried', async () => {
    const { retryDatabase } = require('../src/config/database-retry.js');
    for (const error of [{ code: 'CERT_HAS_EXPIRED' }, { code: 'ERR_TLS_CERT_ALTNAME_INVALID' }, { code: 18 }, { code: 11000 },
        { name: 'MongoServerSelectionError', cause: { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' } }]) {
        let calls = 0;
        await assert.rejects(retryDatabase(async () => { calls++; throw error; }, { sleep: async () => {} }), value => value === error);
        assert.equal(calls, 1);
    }
});

test('transient TLS retry is bounded, uses backoff, and cannot turn persistent failure into success', async () => {
    const { retryDatabase } = require('../src/config/database-retry.js');
    let calls = 0; const delays = [], warnings = [];
    mock.method(console, 'warn', (...args) => warnings.push(args));
    await assert.rejects(retryDatabase(async () => { calls++; throw tlsAlert(); }, {
        stage: 'indexes:Course', attempts: 3, sleep: async milliseconds => delays.push(milliseconds),
    }));
    assert.equal(calls, 3); assert.equal(delays.length, 2); assert.ok(delays[1] > delays[0]);
    assert.equal(JSON.stringify(warnings).includes('fixture-password'), false);
    assert.equal(JSON.stringify(warnings).includes(uri), false);
});

test('retry classifier does not retry all MongoNetworkErrors or override a nested invalid certificate', () => {
    const { isRetryableDatabaseError } = require('../src/config/database-retry.js');
    assert.equal(isRetryableDatabaseError({ name: 'MongoNetworkError', message: 'Unknown permanent failure' }), false);
    assert.equal(isRetryableDatabaseError({ name: 'MongoNetworkError', code: 'ECONNRESET', cause: { code: 'CERT_HAS_EXPIRED' } }), false);
    assert.equal(isRetryableDatabaseError(tlsAlert()), true);
});

test('explicit index bootstrap awaits every model serially and recovers without reusing cached init rejection', async () => {
    const { initializeModels } = require('../src/config/model-indexes.js');
    let running = 0, peak = 0, attempts = 0; const completed = [];
    const model = name => ({ modelName: name,
        init() { assert.fail('A cached init promise must not replace explicit index creation'); },
        collection: { async indexes() { return []; } },
        async createCollection() {},
        async createIndexes() {
            running++; peak = Math.max(peak, running);
            try {
                await new Promise(resolve => setImmediate(resolve));
                if (name === 'Course' && ++attempts === 1) throw tlsAlert();
                completed.push(name);
            } finally { running--; }
        },
    });
    await initializeModels({ Checkout: model('Checkout'), Course: model('Course'), User: model('User') });
    assert.equal(peak, 1); assert.equal(attempts, 2);
    assert.deepEqual(completed.sort(), ['Checkout', 'Course', 'User']);
});

test('index bootstrap propagates duplicate records and stops before later models without deleting anything', async () => {
    const { initializeModels } = require('../src/config/model-indexes.js');
    let attempts = 0; const cause = Object.assign(new Error('private duplicate value'), { code: 11000 });
    await assert.rejects(initializeModels({ Course: { modelName: 'Course', async createCollection() {},
        async createIndexes() { attempts++; throw cause; },
    }, User: { modelName: 'User', createCollection() { assert.fail('Must stop on a permanent index failure'); } } }), error => {
        assert.equal(error.startupStage, 'indexes:Course'); assert.equal(error.cause, cause); return true;
    });
    assert.equal(attempts, 1);
});

test('TLS startup diagnostic retains the nested OpenSSL code while omitting messages and secrets', () => {
    const { logStartupError } = require('../src/config/startup-error.js');
    const lines = []; mock.method(console, 'error', (...args) => lines.push(args));
    const report = logStartupError(tlsAlert());
    assert.equal(report.code, 'ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR');
    assert.equal(JSON.stringify(lines).includes('fixture-password'), false);
});
