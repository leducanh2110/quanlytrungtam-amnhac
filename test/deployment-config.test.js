const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const proxy = require('../src/config/proxy.js');
const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const { rewritesSchema, getTransformedRoutes } = require('@vercel/routing-utils');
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

const frontend = path.resolve(__dirname, '../frontend');
const vercel = () => JSON.parse(fs.readFileSync(path.join(frontend, 'vercel.json'), 'utf8'));
const validateRewrites = new Ajv({ strict: false }).compile(rewritesSchema);

test('New Project can read static Vercel config without executing code or having deployment env yet', () => {
    delete process.env.RENDER_BACKEND_URL;
    const config = vercel();
    const candidates = fs.readdirSync(frontend).filter(name => /^vercel\.(json|ts|js|mjs|cjs|mts|toml)$/.test(name));
    assert.deepEqual(candidates, ['vercel.json']);
    assert.equal(validateRewrites(config.rewrites), true, JSON.stringify(validateRewrites.errors));
    assert.equal(getTransformedRoutes(config).error, null);
    assert.equal(config.outputDirectory, 'dist'); assert.equal(config.buildCommand, 'npm run build');
    assert.equal(config.installCommand, 'npm ci');
    for (const rule of config.rewrites) assert.ok(typeof rule.destination === 'string' && rule.destination.length > 0);
    for (const rule of config.rewrites.slice(0, 2)) assert.deepEqual(rule.env, ['RENDER_BACKEND_URL']);
    assert.equal(config.headers[0].headers[0].value, 'private, no-store');
});

test('official Vercel schema reproduces the reported missing destination error', () => {
    const config = vercel(); delete config.rewrites[0].destination;
    assert.equal(validateRewrites(config.rewrites), false);
    assert.ok(validateRewrites.errors.some(error => error.keyword === 'required' && error.params.missingProperty === 'destination'));
});

test('official route compiler preserves nested API/uploads paths and SPA reload routing', () => {
    const compiled = getTransformedRoutes(vercel()); assert.equal(compiled.error, null);
    const cases = [
        ['/api/auth/login', '$RENDER_BACKEND_URL/api/auth/login'],
        ['/api/about/', '$RENDER_BACKEND_URL/api/about'],
        ['/api/online/webhook/sepay/', '$RENDER_BACKEND_URL/api/online/webhook/sepay'],
        ['/api/tabs/delivery/123/tab?token=fixture&item=456', '$RENDER_BACKEND_URL/api/tabs/delivery/123/tab?token=fixture&item=456'],
        ['/uploads/course-images/fixture.jpg', '$RENDER_BACKEND_URL/uploads/course-images/fixture.jpg'],
        ['/sitemap.xml', '$RENDER_BACKEND_URL/api/seo/sitemap.xml'],
        ['/', '/index.html'], ['/student/orders', '/spa.html'], ['/courses/guitar', '/spa.html'], ['/activate', '/spa.html'],
    ];
    for (const [input, expected] of cases) {
        const url = new URL(input, 'https://frontend.example.test');
        const rule = compiled.routes.find(route => route.dest && new RegExp(route.src).test(url.pathname));
        assert.ok(rule, input); const match = new RegExp(rule.src).exec(url.pathname);
        const destination = rule.dest.replace(/\$(\d+)/g, (_, number) => match[Number(number)] || '') + url.search;
        assert.equal(destination, expected);
        if (input.startsWith('/api/') || input.startsWith('/uploads/')) assert.deepEqual(rule.env, ['RENDER_BACKEND_URL']);
    }
});

test('Vercel noindex headers cover private routes before JavaScript without hiding public pages', () => {
    const compiled = getTransformedRoutes(vercel()); assert.equal(compiled.error, null);
    const headers = pathname => Object.assign({}, ...compiled.routes.filter(route => route.headers && new RegExp(route.src).test(pathname)).map(route => route.headers));
    for (const route of ['/api/auth/login', '/uploads/material-files/private.pdf', '/admin/courses', '/student/orders', '/teacher/classes', '/cart',
        '/activate', '/contact', '/contact/request', '/login', '/register', '/reset-password', '/forgot-password', '/verify-email', '/profile', '/dashboard',
        '/consultations', '/course-consultations', '/tabs/orders/123', '/index.html', '/spa.html']) assert.equal(headers(route)['X-Robots-Tag'], 'noindex, nofollow', route);
    for (const route of ['/', '/courses', '/courses/guitar', '/tabs', '/about', '/sitemap.xml', '/robots.txt']) assert.equal(headers(route)['X-Robots-Tag'], undefined, route);
    assert.equal(headers('/api/auth/login')['Cache-Control'], 'private, no-store');
    assert.equal(headers('/uploads/about/fixture.png')['x-vercel-enable-rewrite-caching'], '1');
    assert.equal(headers('/uploads/about/fixture.png')['Cache-Control'], undefined, 'public/private image caching is decided by the authorized backend response');
    assert.equal(headers('/uploads/material-files/private.pdf')['x-vercel-enable-rewrite-caching'], undefined);
});

function preflight(origin) {
    const env = { ...process.env, VERCEL: '1' };
    if (origin === undefined) delete env.RENDER_BACKEND_URL; else env.RENDER_BACKEND_URL = origin;
    return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
        `try { await import('./frontend/scripts/validate-deployment.mjs'); console.log(JSON.stringify({ok:true})); }
         catch(error) { console.log(JSON.stringify({ok:false,message:error.message})); }`], { cwd: path.resolve(__dirname, '..'), env, encoding: 'utf8' }));
}

test('Vercel build preflight accepts the actual backend and safely rejects bad runtime origins', () => {
    assert.equal(preflight('https://quanlytrungtam-amnhac.onrender.com').ok, true);
    for (const origin of [undefined, '', 'http://localhost:5000', 'https://example.invalid',
        'https://dat-fixture.onrender.com/', 'https://user:private-password@dat-fixture.onrender.com',
        'https://dat-fixture.onrender.com/api', 'https://dat-fixture.onrender.com?token=private-token',
        'https://dat-fixture.onrender.com/#private-token']) {
        const result = preflight(origin); assert.equal(result.ok, false);
        assert.match(result.message, /RENDER_BACKEND_URL/); assert.doesNotMatch(result.message, /private-password|private-token/);
    }
});
