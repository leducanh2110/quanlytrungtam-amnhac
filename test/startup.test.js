const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const dns = require('node:dns');
const mongoose = require('mongoose');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const original = { ...process.env };
const uri = 'mongodb+srv://fixture-user:fixture-password@cluster.example.test/fixture';
beforeEach(() => {
    Object.assign(process.env, { NODE_ENV: 'test', MONGODB_URI: uri, JWT_SECRET: 'fixture-jwt-secret', MONGODB_DNS_SERVERS: '', MONGODB_MAX_POOL_SIZE: '' });
    mock.method(console, 'log', () => {});
});
afterEach(() => { mock.restoreAll(); process.env = { ...original }; });

test('database failure preserves the driver cause without putting credentials in its public message', async () => {
    const driverError = Object.assign(new Error(`querySrv ECONNREFUSED ${uri}`), { code: 'ECONNREFUSED', syscall: 'querySrv' });
    mock.method(mongoose, 'connect', async () => { throw driverError; });
    await assert.rejects(require('../src/config/db.js')(), error => {
        assert.equal(error.cause, driverError);
        assert.ok(!error.message.includes('fixture-password'));
        return true;
    });
});

test('explicit DNS resolvers are applied before an Atlas connection; the URI and TLS options stay intact', async () => {
    process.env.MONGODB_DNS_SERVERS = ' 8.8.8.8, 8.8.4.4 ';
    const calls = [];
    mock.method(dns, 'setServers', servers => calls.push(['dns', servers]));
    mock.method(mongoose, 'connect', async (...args) => { calls.push(['connect', ...args]); return { connection: { host: 'fixture-host' } }; });
    await require('../src/config/db.js')();
    assert.deepEqual(calls[0], ['dns', ['8.8.8.8', '8.8.4.4']]);
    assert.equal(calls[1][1], uri);
    assert.equal(calls[1].slice(2).some(options => options?.tlsAllowInvalidCertificates || options?.tlsInsecure), false);
});

test('without an explicit DNS override, hosting/system DNS remains unchanged', async () => {
    mock.method(dns, 'setServers', () => assert.fail('Default DNS must remain unchanged'));
    mock.method(mongoose, 'connect', async () => ({ connection: { host: 'fixture-host' } }));
    await require('../src/config/db.js')();
});

test('invalid DNS configuration fails before connecting and never echoes its value', async () => {
    process.env.MONGODB_DNS_SERVERS = 'smtp-password-must-stay-private';
    mock.method(mongoose, 'connect', () => assert.fail('Invalid DNS configuration must not connect'));
    await assert.rejects(require('../src/config/db.js')(), error => {
        assert.ok(!error.message.includes(process.env.MONGODB_DNS_SERVERS));
        assert.deepEqual(error.cause.configNames, ['MONGODB_DNS_SERVERS']);
        return true;
    });
});

test('startup logging identifies nested DNS errors but excludes URI, credentials, keys, stacks and duplicate values', () => {
    const { logStartupError } = require('../src/config/startup-error.js');
    const secret = 'secret-never-log';
    const driver = Object.assign(new Error(`querySrv ECONNREFUSED ${uri} ${secret}`), {
        code: 'ECONNREFUSED', syscall: 'querySrv', stack: secret, keyValue: { email: secret },
    });
    const error = new Error('wrapper', { cause: driver });
    error.startupStage = 'database-connect';
    error.uri = uri; error.apiKey = secret;
    const lines = [];
    mock.method(console, 'error', (...args) => lines.push(args));
    const report = logStartupError(error);
    assert.equal(report.stage, 'database-connect');
    assert.equal(report.category, 'database-dns');
    assert.equal(report.code, 'ECONNREFUSED');
    assert.match(report.hint, /MONGODB_DNS_SERVERS/);
    const text = JSON.stringify(lines);
    for (const value of [uri, 'fixture-user', 'fixture-password', secret]) assert.equal(text.includes(value), false);
});

test('safe reports distinguish authentication, authorization, TLS, network and index failures', () => {
    const { logStartupError } = require('../src/config/startup-error.js');
    mock.method(console, 'error', () => {});
    const cases = [
        [{ name: 'MongoServerError', code: 18 }, 'database-authentication'],
        [{ name: 'MongoServerError', code: 8000, message: 'bad auth : Authentication failed.' }, 'database-authentication'],
        [{ name: 'MongoServerError', code: 13 }, 'database-authorization'],
        [{ code: 'CERT_HAS_EXPIRED' }, 'database-tls'],
        [{ name: 'MongooseServerSelectionError', reason: { servers: new Map([['private-host', { error: { code: 'ETIMEDOUT' } }]]) } }, 'database-network'],
        [{ name: 'MongoServerError', code: 11000, keyValue: { email: 'private@example.test' } }, 'database-duplicate-index'],
        [{ name: 'MongoServerError', code: 85 }, 'database-index-conflict'],
        [{ code: 'EADDRINUSE' }, 'http-listen'],
    ];
    for (const [error, category] of cases) assert.equal(logStartupError(error).category, category);
});

test('unknown error fields and configuration values cannot enter startup logs', () => {
    const { logStartupError } = require('../src/config/startup-error.js');
    const lines = [];
    mock.method(console, 'error', (...args) => lines.push(args));
    const error = { name: uri, code: uri, message: uri, stack: uri, startupStage: uri, configNames: [uri] };
    error.cause = error;
    const report = logStartupError(error);
    assert.equal(report.stage, 'startup');
    assert.equal(report.category, 'unexpected');
    assert.equal(JSON.stringify(lines).includes(uri), false);
});

test('environment validation reports only missing names or invalid APP_URL, never values', () => {
    const { logStartupError } = require('../src/config/startup-error.js');
    const validate = require('../src/config/validate.js');
    mock.method(console, 'error', () => {});
    delete process.env.JWT_SECRET;
    assert.throws(validate, error => {
        assert.deepEqual(logStartupError(error).variables, ['JWT_SECRET']);
        return true;
    });
    process.env.JWT_SECRET = 'fixture'; process.env.APP_URL = uri;
    assert.throws(validate, error => {
        const report = logStartupError(error);
        assert.equal(report.category, 'configuration');
        assert.deepEqual(report.variables, ['APP_URL']);
        assert.equal(JSON.stringify(report).includes(uri), false);
        return true;
    });
});

test('an index startup failure retains the failing model and cannot start HTTP or email workers', async () => {
    const app = require('../src/app.js');
    mock.method(app, 'createApp', () => ({ listen() { assert.fail('HTTP must not start before indexes'); } }));
    mock.method(mongoose, 'connect', async () => ({ connection: { host: 'fixture-host' } }));
    const modules = ['modules/payments/checkout.model.js', 'modules/enrollments/consultation.model.js', 'modules/chat/conversation.model.js',
        'modules/chat/message.model.js', 'modules/tuition/model.js', 'modules/payments/coupon.model.js', 'modules/lectures/progress.model.js',
        'modules/courses/model.js', 'shared/storage/cleanup.model.js'];
    const models = modules.map(name => require(`../src/${name}`));
    for (const model of Object.values(mongoose.models)) {
        mock.method(model, 'init', async () => {});
        mock.method(model, 'createCollection', async () => {});
        mock.method(model, 'createIndexes', async () => {});
    }
    mock.method(models[0].collection, 'indexes', async () => []);
    const cause = Object.assign(new Error('E11000 duplicate private@example.test'), { code: 11000 });
    mock.method(models[7], 'createIndexes', async () => { throw cause; });
    mock.method(require('../src/modules/courses/slugs.js'), 'backfill', () => assert.fail('Slug updates must not run before indexes'));
    mock.method(require('../src/modules/payments/service.js'), 'startEmailWorker', () => assert.fail('Email worker must not start'));
    const serverPath = require.resolve('../src/server.js'); delete require.cache[serverPath];
    try {
        await assert.rejects(require(serverPath).start(), error => {
            assert.equal(error.startupStage, 'indexes:Course');
            assert.equal(error.cause, cause);
            return true;
        });
    } finally { delete require.cache[serverPath]; }
});

test('actual entry point exits with a safe DNS diagnostic, including when disconnect itself fails', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dat-startup-'));
    const preload = path.join(folder, 'preload.cjs');
    try {
        fs.writeFileSync(preload, `
            const mongoose = require(${JSON.stringify(require.resolve('mongoose'))});
            require('node:dns').setServers = () => {};
            mongoose.connect = async () => { throw Object.assign(new Error('querySrv ECONNREFUSED fixture-password'), { code: 'ECONNREFUSED', syscall: 'querySrv' }); };
            mongoose.disconnect = async () => { throw new Error('fixture-disconnect-secret'); };
        `);
        const result = spawnSync(process.execPath, ['--require', preload, path.resolve(__dirname, '../src/server.js')], {
            cwd: folder, env: { ...process.env, MONGODB_URI: uri }, encoding: 'utf8', timeout: 10000,
        });
        assert.equal(result.status, 1);
        assert.match(result.stderr, /database-connect/);
        assert.match(result.stderr, /database-dns/);
        for (const value of [uri, 'fixture-password', 'fixture-disconnect-secret', 'UnhandledPromiseRejection']) {
            assert.equal(result.stderr.includes(value), false);
        }
    } finally { fs.unlinkSync(preload); fs.rmdirSync(folder); }
});
