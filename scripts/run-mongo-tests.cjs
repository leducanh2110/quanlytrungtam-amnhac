// Always launches a fresh loopback-only mongod. Never reads the application's .env.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { MongoClient } = require('mongoose').mongo;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function executable() {
    const name = process.platform === 'win32' ? 'mongod.exe' : 'mongod';
    const candidates = [process.env.MONGOD_BINARY, ...(process.env.PATH || '').split(path.delimiter).map(folder => path.join(folder, name))].filter(Boolean);
    if (process.platform === 'win32') {
        const root = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'MongoDB', 'Server');
        const versions = await fs.readdir(root).catch(() => []);
        candidates.push(...versions.sort().reverse().map(version => path.join(root, version, 'bin', name)));
    }
    for (const candidate of candidates) if ((await fs.stat(candidate).catch(() => null))?.isFile()) return candidate;
    throw new Error('Install mongod or set MONGOD_BINARY to run isolated database tests.');
}
async function stop(child) {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    child.kill();
    for (let i = 0; i < 50 && child.exitCode === null && child.signalCode === null; i++) await pause(100);
    if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await new Promise(resolve => child.once('exit', resolve)); }
}
async function main() {
    const replicaSet = process.argv.includes('--replica-set');
    const binary = await executable();
    const probe = net.createServer();
    await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
    const port = probe.address().port; await new Promise(resolve => probe.close(resolve));
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dat-mongo-test-'));
    const database = `dat_commerce_test_${randomUUID().replaceAll('-', '')}`;
    const uri = `mongodb://127.0.0.1:${port}/${database}`;
    let mongo, tests;
    const interrupt = () => { tests?.kill(); mongo?.kill(); };
    process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt);
    try {
        mongo = spawn(binary, ['--dbpath', directory, '--port', String(port), '--bind_ip', '127.0.0.1', '--quiet',
            ...(replicaSet ? ['--replSet', 'isolated'] : [])], { windowsHide: true, stdio: 'ignore' });
        let launchError; mongo.once('error', error => { launchError = error; });
        let ready = false;
        for (let i = 0; i < 60; i++) {
            if (launchError || mongo.exitCode !== null) throw new Error('Isolated mongod could not start.');
            const client = new MongoClient(uri, { directConnection: replicaSet, serverSelectionTimeoutMS: 300, connectTimeoutMS: 300 });
            try {
                await client.connect();
                if (replicaSet) {
                    const admin = client.db('admin');
                    try { await admin.command({ replSetInitiate: { _id: 'isolated', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } }); }
                    catch (error) { if (error.codeName !== 'AlreadyInitialized') throw error; }
                    if (!(await admin.command({ hello: 1 })).isWritablePrimary) { await pause(200); continue; }
                } else await client.db().command({ ping: 1 });
                ready = true; break;
            }
            catch { await pause(200); } finally { await client.close(); }
        }
        if (!ready) throw new Error('Isolated mongod startup timed out.');
        const files = process.argv.slice(2).filter(value => value !== '--replica-set');
        tests = spawn(process.execPath, ['--test', ...(files.length ? files : ['test/commerce-database.test.js', 'test/performance-database.test.js', 'test/customer-roles-database.test.js'])], {
            cwd: path.resolve(__dirname, '..'), windowsHide: true, stdio: 'inherit',
            env: { ...process.env, NODE_ENV: 'test', FILE_STORAGE: 'local', EMAIL_PROVIDER: 'smtp',
                TEST_LIVE_REPLICA: replicaSet ? '1' : '',
                TEST_MONGODB_URI: uri, MONGODB_URI: uri, BREVO_API_KEY: '', SMTP_PASS: '',
                SEPAY_BIDV_VA: '96247TESTONLY', SEPAY_RECONCILIATION_ENABLED: 'false', SEPAY_API_TOKEN: '', JOBS_API_KEY: '', SEPAY_WEBHOOK_API_KEY: 'isolated-test-only' },
        });
        process.exitCode = await new Promise((resolve, reject) => { tests.once('exit', code => resolve(code ?? 1)); tests.once('error', reject); });
    } finally {
        await stop(tests); await stop(mongo);
        process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt);
        const resolved = await fs.realpath(directory), temp = await fs.realpath(os.tmpdir());
        if (path.dirname(resolved) === temp && path.basename(resolved).startsWith('dat-mongo-test-')) {
            await fs.rm(resolved, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
        }
    }
}
main().catch(() => { console.error('Isolated MongoDB tests failed. Check mongod installation and local process permissions.'); process.exitCode = 1; });
