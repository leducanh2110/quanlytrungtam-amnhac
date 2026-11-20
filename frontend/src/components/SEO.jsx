import { Helmet } from 'react-helmet-async';
export default function SEO({ title = 'DAT music center — Trung tâm Guitar chuyên nghiệp',
  description = 'Học Guitar Acoustic, Classic, Fingerstyle và Electric cùng giảng viên giàu kinh nghiệm. Khám phá khóa học online, tab guitar và bản nhạc tại DAT music center.', path }) {
  const summary = String(description || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
  return <Helmet>
    <title>{title}</title>
    <meta name="description" content={summary} />
    <meta property="og:title" content={title} /><meta property="og:description" content={summary} />
    {path && <link rel="canonical" href={new URL(path, window.location.origin).href} />}
  </Helmet>;
}
