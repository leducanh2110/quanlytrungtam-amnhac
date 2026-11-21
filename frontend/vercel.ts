// Vercel project Root Directory: frontend. Domain is configuration, not a secret.
// Set RENDER_BACKEND_URL in Vercel Environment after Render assigns the domain.
// This deployment configuration runs before Vite; no VITE_* variable is needed.
const value = process.env.RENDER_BACKEND_URL?.trim();
const invalid = () => new Error('Set RENDER_BACKEND_URL to the HTTPS origin assigned to your Render backend (no credentials, path, query or fragment).');
if (!value) throw invalid();
let backend;
try { backend = new URL(value); } catch { throw invalid(); }
if (backend.protocol !== 'https:' || !/^[a-z0-9][a-z0-9-]*\.onrender\.com$/.test(backend.hostname)
    || backend.username || backend.password || backend.port || backend.pathname !== '/' || backend.search || backend.hash) throw invalid();

export const config = {
    framework: 'vite',
    installCommand: 'npm ci',
    buildCommand: 'npm run build',
    outputDirectory: 'dist',
    rewrites: [
        { source: '/api/:path*', destination: `${backend.origin}/api/:path*` },
        { source: '/uploads/:path*', destination: `${backend.origin}/uploads/:path*` },
        // Keep this last so /api and /uploads never return the React HTML page.
        { source: '/(.*)', destination: '/index.html' },
    ],
    headers: [
        // Do not cache payment status, private content or short-lived B2 redirects.
        { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
        { source: '/uploads/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
    ],
};
