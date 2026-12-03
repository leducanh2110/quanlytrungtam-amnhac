const { test, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const express = require('express');
const { publicOrigin, courseEntry, sitemapXml, createSitemapHandler } = require('../src/modules/seo/sitemap.js');
const original = { ...process.env };
afterEach(() => { process.env = { ...original }; mock.restoreAll(); });
const frontend = () => import(pathToFileURL(path.resolve(__dirname, '../frontend/src/lib/seo.js')).href);

test('SEO: public canonical URLs exclude tracking, fragments and preview domains; all other routes are noindex', async () => {
    const { pageMetadata, isPublicPath, DEFAULT_SITE_ORIGIN } = await frontend();
    for (const route of ['/', '/courses', '/tabs', '/about', '/courses/guitar-co-ban']) {
        assert.equal(isPublicPath(route), true);
        const meta = pageMetadata({ pathname: route + '?token=private-value#private-fragment' });
        assert.equal(meta.canonical, DEFAULT_SITE_ORIGIN + route); assert.match(meta.robots, /^index,/);
        assert.doesNotMatch(JSON.stringify(meta), /private-value|private-fragment/);
        const preview = pageMetadata({ pathname: route, preview: true });
        assert.equal(preview.canonical, null); assert.equal(preview.image, null); assert.match(preview.robots, /^noindex,/);
    }
    for (const route of ['/admin/courses', '/student/orders', '/teacher/classes', '/cart', '/activate', '/contact', '/contact/request',
        '/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/tabs/orders/123', '/dashboard', '/profile',
        '/consultations', '/course-consultations', '/api/courses', '/uploads/private.pdf', '/unknown', '/courses/../../admin']) {
        const meta = pageMetadata({ pathname: route, path: '/', noindex: false });
        assert.equal(meta.canonical, null, route); assert.equal(meta.image, null, route); assert.match(meta.robots, /^noindex,/, route);
    }
    assert.equal(pageMetadata({ pathname: '/courses/guitar', noindex: true }).canonical, null);
    assert.equal(pageMetadata({ pathname: '/courses/guitar', requestOrigin: 'https://preview-fixture.vercel.app' }).robots, 'noindex, nofollow');
    assert.equal(pageMetadata({ requestOrigin: DEFAULT_SITE_ORIGIN }).canonical, `${DEFAULT_SITE_ORIGIN}/`);
    assert.equal(pageMetadata({ pathname: '/courses', path: 'https://attacker.test/' }).canonical, null);
});

test('SEO: metadata sanitizes summaries and never emits temporary/private images or invented structured data', async () => {
    const { pageMetadata, structuredPageData, serializeStructuredData } = await frontend();
    const course = { title: '</script><script>alert(1)</script>', description: '<b>Học đàn</b>\n  với giảng viên.' };
    const meta = pageMetadata({ pathname: '/courses/guitar', description: course.description,
        image: 'https://storage.test/private.mp4?X-Amz-Signature=private-value' });
    assert.equal(meta.description, 'Học đàn với giảng viên.'); assert.match(meta.image, /\/media\/guitar-study.jpg$/);
    const data = structuredPageData(meta, course), serialized = serializeStructuredData(data);
    assert.equal(data['@type'], 'Course'); assert.equal(data.provider.name, 'DAT Music Center');
    assert.doesNotMatch(serialized, /<|>|private-value|aggregateRating|review|address|offers/);
    assert.deepEqual(JSON.parse(serialized), data);
    assert.equal(structuredPageData(pageMetadata({ pathname: '/student/lectures' }), course), null);
    assert.equal(structuredPageData(pageMetadata({ pathname: '/' }))['@graph'].length, 2);
    const image = '/uploads/course-images/01234567-89ab-cdef-0123-456789abcde1.png';
    assert.ok(pageMetadata({ pathname: '/courses/guitar', image }).image.endsWith(image));
});

test('SEO: configured canonical origin is validated without reflecting secret values', async () => {
    const { siteOrigin } = await frontend();
    assert.equal(siteOrigin('https://music.example/'), 'https://music.example');
    for (const value of ['http://localhost:5173', 'https://user:private-value@music.example', 'https://music.example/path', 'https://music.example?token=private-value']) {
        assert.throws(() => siteOrigin(value), error => /VITE_SITE_URL/.test(error.message) && !error.message.includes('private-value'));
    }
    process.env.NODE_ENV = 'production'; delete process.env.APP_URL;
    assert.throws(publicOrigin, error => error.status === 503 && error.code === 'SEO_CONFIG_INVALID');
    for (const value of ['https://user:private-value@music.example', 'https://music.example?token=private-value', 'http://localhost:5173']) {
        process.env.APP_URL = value;
        assert.throws(publicOrigin, error => error.status === 503 && !error.message.includes('private-value'));
    }
    process.env.APP_URL = 'https://music.example'; assert.equal(publicOrigin(), 'https://music.example');
    process.env.NODE_ENV = 'development'; process.env.APP_URL = 'http://localhost:5173'; assert.equal(publicOrigin(), 'http://localhost:5173');
});

test('SEO: XML sitemap includes only public URLs with real lastmod, legacy IDs and escaped XML', () => {
    const courses = [{ _id: 'a'.repeat(24), slug: 'guitar-co-ban', updatedAt: '2026-11-20T12:00:00.000Z' },
        { _id: 'b'.repeat(24), updatedAt: 'invalid' }, { slug: 'guitar-co-ban' }, { slug: '../admin?token=private-value' }];
    const xml = sitemapXml('https://music.example', courses);
    assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
    assert.equal((xml.match(/<url>/g) || []).length, 6);
    assert.match(xml, /<lastmod>2026-11-20T12:00:00.000Z<\/lastmod>/);
    assert.match(xml, new RegExp(`/courses/${'b'.repeat(24)}`));
    assert.doesNotMatch(xml, /admin|student|teacher|private-value|Invalid|undefined|priority|changefreq/);
    assert.match(sitemapXml('https://music.example?x=&y=', []), /&amp;/);
    assert.equal(courseEntry({ slug: '../../admin' }, 'https://music.example'), null);
});

async function serve(t, handler) {
    const app = express(); app.get('/sitemap.xml', handler);
    app.use((error, _req, res, _next) => res.status(error.status || 503).json({ code: error.code || 'UNAVAILABLE' }));
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
    return () => fetch(`http://127.0.0.1:${server.address().port}/sitemap.xml`);
}
function queryFixture(read) {
    return { find() { const query = {};
        for (const name of ['select', 'sort', 'limit', 'maxTimeMS']) query[name] = value => { read.steps.push([name, value]); return query; };
        query.lean = read; return query;
    } };
}

test('SEO: XML handler coalesces requests, caches briefly and projects only public course identifiers', async t => {
    let now = 1000, calls = 0, release;
    const read = () => { calls++; return new Promise(resolve => { release = resolve; }); }; read.steps = [];
    const request = await serve(t, createSitemapHandler({ model: queryFixture(read), origin: () => 'https://music.example', now: () => now }));
    const first = request(), second = request();
    for (let attempt = 0; !release && attempt < 50; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(release); release([{ slug: 'guitar', updatedAt: '2026-11-20' }]);
    const [a, b] = await Promise.all([first, second]);
    assert.equal(a.status, 200); assert.equal(b.status, 200); assert.equal(calls, 1);
    assert.match(a.headers.get('Content-Type'), /application\/xml/); assert.match(a.headers.get('Cache-Control'), /s-maxage=60/);
    assert.equal(await a.text(), await b.text()); await (await request()).text(); assert.equal(calls, 1);
    assert.deepEqual(read.steps[0], ['select', '_id slug updatedAt']); assert.deepEqual(read.steps.at(-1), ['maxTimeMS', 10000]);
    now += 61000; release = null; const next = request();
    for (let attempt = 0; !release && attempt < 50; attempt++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(calls, 2); release([]); assert.equal((await next).status, 200);
});

test('SEO: database failures are not cached or disguised as a successful empty sitemap', async t => {
    let calls = 0;
    const read = async () => { calls++; if (calls === 1) throw new Error('fixture failure'); return []; }; read.steps = [];
    const request = await serve(t, createSitemapHandler({ model: queryFixture(read), origin: () => 'https://music.example' }));
    const failed = await request(); assert.equal(failed.status, 503); assert.equal(failed.headers.get('Cache-Control'), 'no-store');
    const recovered = await request(); assert.equal(recovered.status, 200); assert.match(await recovered.text(), /<loc>https:\/\/music.example\/courses<\/loc>/);
    assert.equal(calls, 2);
});

test('SEO: sitemap limits fail clearly instead of silently omitting courses', async t => {
    const read = async () => Array.from({ length: 49997 }, () => ({ slug: 'fixture' })); read.steps = [];
    const request = await serve(t, createSitemapHandler({ model: queryFixture(read), origin: () => 'https://music.example' }));
    const res = await request(); assert.equal(res.status, 503); assert.equal((await res.json()).code, 'SITEMAP_TOO_LARGE');
    assert.ok(read.steps.some(([name, value]) => name === 'limit' && value === 49997));
});

test('SEO: Vite produces a crawlable production shell, preview noindex, and robots with the canonical sitemap', async () => {
    const { default: plugin, robotsText, seoBuildConfig } = await import(pathToFileURL(path.resolve(__dirname, '../frontend/scripts/seo.mjs')).href);
    const production = seoBuildConfig({ VITE_SITE_URL: 'https://music.example', VERCEL_ENV: 'production', VITE_GOOGLE_SITE_VERIFICATION: 'fixture-token' });
    assert.equal(robotsText(production), 'User-agent: *\nAllow: /\n\nSitemap: https://music.example/sitemap.xml\n');
    assert.doesNotMatch(robotsText(production), /Disallow: \/(admin|student|login)/);
    const tags = plugin(production).transformIndexHtml();
    assert.ok(tags.some(tag => tag.attrs.name === 'description'));
    assert.ok(!tags.some(tag => tag.attrs.name === 'robots' || tag.attrs.rel === 'canonical'));
    const preview = seoBuildConfig({ VERCEL_ENV: 'preview' });
    assert.equal(robotsText(preview), 'User-agent: *\nAllow: /\n');
    assert.ok(plugin(preview).transformIndexHtml().some(tag => tag.attrs.name === 'robots' && tag.attrs.content.includes('noindex')));
    const shell = '<head><title data-seo-shell>DAT Music Center</title></head>';
    const bundle = { 'index.html': { type: 'asset', source: shell } };
    const assets = {};
    plugin(production).generateBundle.handler.call({ emitFile: asset => { assets[asset.fileName] = asset.source; } }, {}, bundle);
    assert.equal(assets['spa.html'], shell);
    assert.match(assets['robots.txt'], /https:\/\/music.example\/sitemap.xml/);
    const home = bundle['index.html'].source;
    assert.match(home, /<title[^>]*>DAT Music Center – Trung tâm âm nhạc/);
    assert.match(home, /rel="canonical" href="https:\/\/music.example\/"/);
    assert.match(home, /property="og:image" content="https:\/\/music.example\/media\/guitar-study.jpg"/);
    assert.match(home, /name="google-site-verification" content="fixture-token"/);
    const json = JSON.parse(home.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)[1]);
    assert.deepEqual(json['@graph'].map(item => item['@type']), ['Organization', 'WebSite']);
    assert.equal(json['@graph'][0].logo, 'https://music.example/favicon.svg');
    assert.throws(() => seoBuildConfig({ VITE_GOOGLE_SITE_VERIFICATION: '<meta>' }), /VITE_GOOGLE_SITE_VERIFICATION/);
});

test('SEO: Express sends noindex even for unauthenticated API, upload and private-page failures', async t => {
    Object.assign(process.env, { NODE_ENV: 'test', FILE_STORAGE: 'local', TRUST_PROXY_HOPS: '0' });
    mock.method(require('../src/modules/materials/model.js'), 'findOne', () => ({ select: async () => null }));
    const read = async () => [{ slug: 'guitar-co-ban', updatedAt: '2026-11-20' }]; read.steps = [];
    mock.method(require('../src/modules/courses/model.js'), 'find', queryFixture(read).find);
    process.env.APP_URL = 'https://music.example';
    const app = require('../src/app.js').createApp();
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
    for (const route of ['/api/auth/profile', '/api/unknown', '/uploads/course-images/missing.png', '/student/orders', '/tabs/orders/unknown', '/health/live']) {
        const res = await fetch(`http://127.0.0.1:${server.address().port}${route}`);
        assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow', route); await res.text();
    }
    const xml = await fetch(`http://127.0.0.1:${server.address().port}/api/seo/sitemap.xml`);
    assert.equal(xml.status, 200); assert.match(xml.headers.get('Content-Type'), /application\/xml/);
    assert.match(await xml.text(), /https:\/\/music.example\/courses\/guitar-co-ban/);
});
