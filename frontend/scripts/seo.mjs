import { pageMetadata, siteOrigin } from '../src/lib/seo.js';

export function seoBuildConfig(env) {
  return { origin: siteOrigin(env.VITE_SITE_URL || undefined), preview: env.VERCEL_ENV === 'preview' };
}

export function robotsText({ origin, preview }) {
  if (preview) return 'User-agent: *\nDisallow: /\n';
  // Do not disallow account pages: crawlers must see their noindex headers.
  return `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}

export default function seoAssets(config) {
  return {
    name: 'dat-seo-assets',
    transformIndexHtml() {
      const meta = pageMetadata({ origin: config.origin, preview: config.preview });
      // No canonical in the shared SPA shell: it would incorrectly canonicalize
      // every deep link to the homepage before JavaScript renders that page.
      return [
        { tag: 'meta', attrs: { name: 'description', content: meta.description, 'data-seo-shell': '' }, injectTo: 'head' },
        ...(config.preview ? [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow', 'data-seo-shell': '' }, injectTo: 'head' }] : []),
      ];
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsText(config) });
    },
    configureServer(server) {
      server.middlewares.use('/robots.txt', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(robotsText(config));
      });
    },
  };
}
