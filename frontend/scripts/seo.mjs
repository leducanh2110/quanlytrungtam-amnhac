import { pageMetadata, serializeStructuredData, siteOrigin, SITE_NAME, structuredPageData } from '../src/lib/seo.js';

export function seoBuildConfig(env) {
  const verification = env.VITE_GOOGLE_SITE_VERIFICATION?.trim();
  if (verification && !/^[A-Za-z0-9_-]+$/.test(verification)) {
    throw new Error('VITE_GOOGLE_SITE_VERIFICATION must contain only the Search Console HTML tag content value.');
  }
  return { origin: siteOrigin(env.VITE_SITE_URL || undefined), preview: env.VERCEL_ENV === 'preview', verification };
}

export function robotsText({ origin, preview }) {
  if (preview) return 'User-agent: *\nAllow: /\n';
  // Do not disallow account pages: crawlers must see their noindex headers.
  return `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}

const escapeHtml = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function homepageHtml(html, config) {
  if (config.preview) return html;
  const meta = pageMetadata({ origin: config.origin });
  const openGraph = { type: 'website', site_name: SITE_NAME, locale: 'vi_VN', title: meta.title,
    description: meta.description, url: meta.canonical, image: meta.image, 'image:alt': `${SITE_NAME} – Tự học âm nhạc` };
  const tags = [
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}" data-seo-shell>`,
    ...Object.entries(openGraph).map(([key, value]) => `<meta property="og:${key}" content="${escapeHtml(value)}" data-seo-shell>`),
    `<script type="application/ld+json" data-seo-shell>${serializeStructuredData(structuredPageData(meta))}</script>`,
  ];
  if (config.verification) tags.push(`<meta name="google-site-verification" content="${config.verification}">`);
  return html.replace(/<title data-seo-shell>[^<]*<\/title>/, `<title data-seo-shell>${escapeHtml(meta.title)}</title>`)
    .replace('</head>', closing => `  ${tags.join('\n  ')}\n${closing}`);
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
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const index = bundle['index.html'];
        if (index?.type !== 'asset' || typeof index.source !== 'string') throw new Error('Expected Vite to emit index.html.');
        // Keep deep links free of homepage canonicals and social metadata before React renders.
        this.emitFile({ type: 'asset', fileName: 'spa.html', source: index.source });
        index.source = homepageHtml(index.source, config);
        this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsText(config) });
      },
    },
    configureServer(server) {
      server.middlewares.use('/robots.txt', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(robotsText(config));
      });
    },
  };
}
