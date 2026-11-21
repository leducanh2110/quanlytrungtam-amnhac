// New Project reads vercel.json without needing deployment variables. Validate
// the runtime rewrite origin during the Vercel build, when those variables exist.
// Local Vite builds do not depend on hosting-specific configuration.
if (process.env.VERCEL === '1') {
    const value = process.env.RENDER_BACKEND_URL;
    const invalid = () => new Error('Set RENDER_BACKEND_URL to your Render HTTPS origin, without credentials, trailing slash, path, query or fragment.');
    let backend;
    try { backend = new URL(value); } catch { throw invalid(); }
    if (backend.protocol !== 'https:' || !/^[a-z0-9][a-z0-9-]*\.onrender\.com$/.test(backend.hostname)
        || backend.username || backend.password || backend.port || backend.pathname !== '/'
        || backend.search || backend.hash || value !== backend.origin) throw invalid();
}
