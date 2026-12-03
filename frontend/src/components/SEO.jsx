import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import { pageMetadata, serializeStructuredData, structuredPageData, SITE_NAME } from '../lib/seo.js';

export default function SEO({ title, description, path, image, noindex, course, fallback = false } = {}) {
  const { pathname } = useLocation();
  const meta = pageMetadata({ pathname, title, description, path, image, noindex,
    origin: import.meta.env.VITE_SITE_URL || undefined, requestOrigin: globalThis.location?.origin,
    preview: import.meta.env.VITE_SEO_PREVIEW === true });
  const canonical = fallback ? null : meta.canonical;
  const socialImage = fallback ? null : meta.image;
  const structuredData = fallback ? null : structuredPageData(meta, course);
  return <Helmet>
    <title>{meta.title}</title>
    <meta name="description" content={meta.description} />
    <meta name="robots" content={meta.robots} />
    <meta property="og:title" content={meta.title} />
    <meta property="og:description" content={meta.description} />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content={SITE_NAME} />
    <meta property="og:locale" content="vi_VN" />
    <meta name="twitter:card" content={socialImage ? 'summary_large_image' : 'summary'} />
    <meta name="twitter:title" content={meta.title} />
    <meta name="twitter:description" content={meta.description} />
    {canonical && <link rel="canonical" href={canonical} />}
    {canonical && <meta property="og:url" content={canonical} />}
    {socialImage && <meta property="og:image" content={socialImage} />}
    {socialImage && <meta property="og:image:alt" content={meta.title} />}
    {socialImage && <meta name="twitter:image" content={socialImage} />}
    {structuredData && <script type="application/ld+json">{serializeStructuredData(structuredData)}</script>}
  </Helmet>;
}
