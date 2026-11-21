const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const proxy = require('../src/config/proxy.js');
const original = { ...process.env };
afterEach(() => { mock.restoreAll(); process.env = { ...original }; });

test('proxy defaults are bounded in production and disabled for local development', () => {
    delete process.env.TRUST_PROXY_HOPS;
    process.env.NODE_ENV = 'production'; assert.equal(proxy(), 1);
    process.env.NODE_ENV = 'development'; assert.equal(proxy(), false);
    process.env.TRUST_PROXY_HOPS = '2'; assert.equal(proxy(), 2);
    process.env.TRUST_PROXY_HOPS = '0'; assert.equal(proxy(), false);
    for (const value of ['true', '-1', '1.5', '6', 'private-value']) {
        process.env.TRUST_PROXY_HOPS = value;
        assert.throws(proxy, error => error.code === 'CONFIG_INVALID'
            && error.configNames[0] === 'TRUST_PROXY_HOPS' && !error.message.includes(value));
    }
});

async function serve(t) {
    const app = require('../src/app.js').createApp();
    // Keep this probe on the app, outside /api, with a dedicated limiter store.
    // Express handlers added after the app's 404 handler would not be reachable,
    // so a mounted probe uses the same compiled trust function in an isolated app.
    const probe = express(); probe.set('trust proxy', app.get('trust proxy'));
    probe.use(rateLimit({ windowMs: 60000, limit: 2, standardHeaders: true, legacyHeaders: false }));
    probe.get('/probe', (req, res) => res.json({ ip: req.ip, secure: req.secure }));
    const server = await new Promise(resolve => { const listener = probe.listen(0, '127.0.0.1', () => resolve(listener)); });
    t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
    return async chain => fetch(`http://127.0.0.1:${server.address().port}/probe`, {
        headers: { 'X-Forwarded-For': chain, 'X-Forwarded-Proto': 'https' },
    });
}

test('configured proxy gives independent per-client rate limits and ignores forged left prefixes', async t => {
    Object.assign(process.env, { NODE_ENV: 'production', TRUST_PROXY_HOPS: '1', FILE_STORAGE: 'local' });
    const request = await serve(t);
    let response = await request('192.0.2.99, 198.51.100.10');
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), { ip: '198.51.100.10', secure: true });
    response = await request('192.0.2.88, 198.51.100.10'); assert.equal(response.status, 200);
    response = await request('192.0.2.77, 198.51.100.10'); assert.equal(response.status, 429);
    response = await request('192.0.2.99, 198.51.100.11'); assert.equal(response.status, 200);
    assert.equal((await response.json()).ip, '198.51.100.11');
});

test('a verified two-hop topology can be configured without trusting the whole header', async t => {
    Object.assign(process.env, { NODE_ENV: 'production', TRUST_PROXY_HOPS: '2', FILE_STORAGE: 'local' });
    const request = await serve(t);
    const response = await request('192.0.2.99, 198.51.100.10, 203.0.113.1');
    assert.equal((await response.json()).ip, '198.51.100.10');
});

function vercel(origin) {
    const env = { ...process.env };
    if (origin === undefined) delete env.RENDER_BACKEND_URL; else env.RENDER_BACKEND_URL = origin;
    return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
        `try { const {config}=await import('./frontend/vercel.ts'); console.log(JSON.stringify({ok:true,config})); }
         catch(error) { console.log(JSON.stringify({ok:false,message:error.message})); }`], { cwd: require('node:path').resolve(__dirname, '..'), env, encoding: 'utf8' }));
}

test('Vercel reads its backend origin from environment and puts external rewrites before SPA fallback', () => {
    const result = vercel('https://dat-fixture.onrender.com/');
    assert.equal(result.ok, true);
    assert.deepEqual(result.config.rewrites, [
        { source: '/api/:path*', destination: 'https://dat-fixture.onrender.com/api/:path*' },
        { source: '/uploads/:path*', destination: 'https://dat-fixture.onrender.com/uploads/:path*' },
        { source: '/(.*)', destination: '/index.html' },
    ]);
    assert.equal(result.config.outputDirectory, 'dist'); assert.equal(result.config.buildCommand, 'npm run build');
    assert.equal(result.config.installCommand, 'npm ci');
    assert.equal(result.config.headers[0].headers[0].value, 'private, no-store');
});

test('Vercel configuration fails safely before deploy if domain is missing, invalid or includes secrets', () => {
    for (const origin of [undefined, '', 'http://localhost:5000', 'https://example.invalid',
        'https://user:private-password@dat-fixture.onrender.com', 'https://dat-fixture.onrender.com/api',
        'https://dat-fixture.onrender.com?token=private-token', 'https://dat-fixture.onrender.com/#private-token']) {
        const result = vercel(origin); assert.equal(result.ok, false);
        assert.match(result.message, /RENDER_BACKEND_URL/); assert.doesNotMatch(result.message, /private-password|private-token/);
    }
});
