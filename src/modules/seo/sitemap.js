const Course = require('../courses/model.js');
const PUBLIC_PATHS = ['/', '/courses', '/tabs', '/about'];
const MAX_COURSES = 50000 - PUBLIC_PATHS.length;

function publicOrigin() {
    const value = process.env.APP_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173');
    let url;
    try { url = new URL(value); } catch { /* Return only a configuration name, never its value. */ }
    const local = process.env.NODE_ENV !== 'production' && url?.protocol === 'http:'
        && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!url || (!local && url.protocol !== 'https:') || url.username || url.password
        || url.pathname !== '/' || url.search || url.hash) {
        throw Object.assign(new Error('APP_URL must be the public frontend origin.'), { status: 503, code: 'SEO_CONFIG_INVALID' });
    }
    return url.origin;
}

function courseEntry(course, origin) {
    const segment = course.slug || String(course._id || '');
    // Match the existing public course route; never emit query tokens or paths.
    if (!/^[a-z0-9-]{1,250}$/i.test(segment)) return null;
    const entry = { url: `${origin}/courses/${segment}` };
    const date = course.updatedAt && new Date(course.updatedAt);
    if (date && Number.isFinite(date.getTime())) entry.updatedAt = date.toISOString();
    return entry;
}

const xmlEscape = value => String(value).replace(/[<>&"']/g, character => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[character]);
function sitemapXml(origin, courses) {
    const entries = [...PUBLIC_PATHS.map(path => ({ url: `${origin}${path}` })), ...courses.map(course => courseEntry(course, origin)).filter(Boolean)];
    const seen = new Set();
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + entries.filter(entry => !seen.has(entry.url) && seen.add(entry.url)).map(entry =>
            `  <url><loc>${xmlEscape(entry.url)}</loc>${entry.updatedAt ? `<lastmod>${entry.updatedAt}</lastmod>` : ''}</url>`).join('\n')
        + '\n</urlset>\n';
}

function createSitemapHandler({ model = Course, origin = publicOrigin, now = Date.now } = {}) {
    let cached, pending;
    return async (_req, res, next) => {
        try {
            const base = origin();
            let result = cached;
            if (!cached || cached.origin !== base || cached.expires <= now()) {
                if (!pending || pending.origin !== base) {
                    const task = (async () => {
                        const courses = await model.find(require('../courses/catalog.js').publicCourseFilter).select('_id slug updatedAt').sort({ updatedAt: -1, _id: 1 }).limit(MAX_COURSES + 1).maxTimeMS(10000).lean();
                        if (courses.length > MAX_COURSES) throw Object.assign(new Error('Sitemap requires pagination.'), { status: 503, code: 'SITEMAP_TOO_LARGE' });
                        return { origin: base, xml: sitemapXml(base, courses), expires: now() + 60000 };
                    })();
                    pending = { origin: base, task };
                }
                const current = pending;
                try { result = await current.task; cached = result; } finally { if (pending === current) pending = null; }
            }
            res.set('Cache-Control', 'public, max-age=0, s-maxage=60');
            res.type('application/xml').send(result.xml);
        } catch (error) {
            res.set('Cache-Control', 'no-store'); next(error);
        }
    };
}

module.exports = { publicOrigin, courseEntry, sitemapXml, createSitemapHandler };
