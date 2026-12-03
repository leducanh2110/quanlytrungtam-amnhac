import { BRAND_NAME as SITE_NAME } from '../config/branding.js';

export { SITE_NAME };
export const DEFAULT_SITE_ORIGIN = 'https://dat-music-center.vercel.app';
export const PUBLIC_PAGES = {
  '/': {
    title: `${SITE_NAME} – Trung tâm âm nhạc & Khóa học Guitar, Piano`,
    description: 'DAT Music Center cung cấp khóa tự học guitar và piano qua video, tài liệu, cùng tab guitar và bản nhạc để bạn luyện tập theo tiến độ của mình.',
  },
  '/courses': {
    title: `Khóa học âm nhạc online | ${SITE_NAME}`,
    description: 'Khám phá các khóa tự học guitar và piano tại DAT Music Center. Xem lộ trình, nội dung bài giảng và video học thử của từng khóa.',
  },
  '/tabs': {
    title: `Tab Guitar & Bản nhạc | ${SITE_NAME}`,
    description: 'Khám phá tab guitar và bản nhạc tại DAT Music Center. Chọn tài liệu yêu thích, thanh toán QR và nhận tài liệu cùng video đánh mẫu qua email.',
  },
  '/about': {
    title: `Giới thiệu trung tâm âm nhạc | ${SITE_NAME}`,
    description: 'Giới thiệu DAT Music Center, không gian học tập và đội ngũ giảng viên. Tìm hiểu chuyên môn và cách đồng hành cùng học viên của trung tâm.',
  },
};

export function siteOrigin(value = DEFAULT_SITE_ORIGIN) {
  let url;
  try { url = new URL(value); } catch { throw new Error('VITE_SITE_URL must be a public HTTPS origin.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port
      || url.pathname !== '/' || url.search || url.hash) throw new Error('VITE_SITE_URL must be a public HTTPS origin without credentials, path, query or fragment.');
  return url.origin;
}

export function cleanPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null;
  return value.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
}

export function isPublicPath(value) {
  const path = cleanPath(value);
  return !!path && (Object.hasOwn(PUBLIC_PAGES, path) || /^\/courses\/[a-z0-9-]+$/i.test(path));
}

export function summary(value, fallback = PUBLIC_PAGES['/'].description) {
  return String(value || fallback).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 160) || fallback;
}

export function pageMetadata({ pathname = '/', path, title, description, image, noindex = false, preview = false, origin = DEFAULT_SITE_ORIGIN, requestOrigin } = {}) {
  const base = siteOrigin(origin), current = cleanPath(pathname);
  const canonicalPath = cleanPath(path || pathname);
  const deploymentAlias = requestOrigin && requestOrigin !== base && new URL(requestOrigin).hostname.endsWith('.vercel.app');
  const indexable = !preview && !deploymentAlias && !noindex && isPublicPath(current) && isPublicPath(canonicalPath);
  const defaults = PUBLIC_PAGES[canonicalPath] || PUBLIC_PAGES['/courses'];
  const canonical = indexable ? new URL(canonicalPath, base).href : null;
  // Only stable public images are suitable for metadata; never use a signed URL.
  const publicImage = typeof image === 'string' && /^\/(uploads\/course-images\/[a-f0-9-]{36}\.(jpg|png|webp)|media\/[a-z0-9._-]+)$/i.test(image)
    ? image : '/media/guitar-study.jpg';
  return {
    title: title || (isPublicPath(current) ? defaults.title : `Tài khoản | ${SITE_NAME}`),
    description: summary(description, isPublicPath(current) ? defaults.description : 'Quản lý tài khoản và hoạt động học tập tại DAT Music Center.'),
    robots: indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow',
    canonical,
    image: canonical ? new URL(publicImage, base).href : null,
  };
}

export function serializeStructuredData(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

export function structuredPageData(meta, course) {
  if (!meta.canonical) return null;
  const origin = new URL(meta.canonical).origin;
  const organization = { '@type': 'Organization', '@id': `${origin}/#organization`, name: SITE_NAME,
    url: `${origin}/`, logo: `${origin}/favicon.svg` };
  if (course) return {
    '@context': 'https://schema.org', '@type': 'Course', name: String(course.title),
    description: meta.description, url: meta.canonical, image: meta.image, provider: organization,
  };
  if (meta.canonical === `${origin}/`) return {
    '@context': 'https://schema.org', '@graph': [organization,
      { '@type': 'WebSite', '@id': `${origin}/#website`, name: SITE_NAME, url: `${origin}/`, inLanguage: 'vi-VN',
        publisher: { '@id': organization['@id'] } }],
  };
  return null;
}
