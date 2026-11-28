import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { Button, Card, Skeleton } from '../../../components/ui/index.jsx';
import AboutImage from '../components/AboutImage.jsx';
import SEO from '../../../components/SEO.jsx';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { aboutService } from '../api/about.js';

export default function AboutUs() {
  const [revision, setRevision] = useState(0);
  const { data, loading, error } = useRemoteData(String(revision), aboutService.get);
  const settings = data?.settings;
  const photos = data?.photos || [];
  const instructors = data?.instructors || [];
  return <div className="page-shell">
    <SEO title="About us | DAT music center" description={settings?.introduction || 'Giới thiệu trung tâm DAT music center và đội ngũ giảng viên.'} path="/about" noindex={!!error} />
    {loading ? <div role="status" aria-label="Đang tải giới thiệu" className="space-y-8"><Skeleton className="h-12 w-2/3" /><div className="grid lg:grid-cols-2 gap-10"><Skeleton className="h-64" /><Skeleton className="h-80" /></div></div>
      : error ? <Card className="p-8 space-y-4"><h1 className="page-heading">About us</h1><p role="alert" className="text-red-600">{error}</p><Button variant="secondary" onClick={() => setRevision(value => value + 1)}>Tải lại giới thiệu</Button></Card>
        : settings && <>
          <section aria-labelledby="about-center-heading" className="grid lg:grid-cols-[1fr_1.05fr] gap-9 lg:gap-16 items-center py-3 sm:py-6">
            <div><p className="eyebrow !mb-5">About us · DAT music center</p><h1 id="about-center-heading" className="editorial-heading text-4xl sm:text-5xl xl:text-[56px] break-words [overflow-wrap:anywhere]">{settings.headline}</h1><p className="text-sm sm:text-base text-slate-600 leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere] mt-7">{settings.introduction}</p><Link className="inline-flex gap-2 items-center mt-7 text-sm font-medium text-primary py-2" to="/courses">Khám phá khóa học <ArrowUpRight size={16} /></Link></div>
            <figure><AboutImage src={photos[0]?.image} sizes="(min-width: 1024px) 640px, 100vw" alt={photos[0]?.caption || 'Không gian trung tâm DAT music center'} loading="eager" className="aspect-[4/3] rounded-lg" emptyMessage="Ảnh trung tâm đang được cập nhật" />{photos[0]?.caption && <figcaption className="text-xs text-slate-500 mt-3 break-words">{photos[0].caption}</figcaption>}</figure>
          </section>
          {photos.length > 1 && <section aria-labelledby="about-gallery-heading" className="border-t border-border mt-12 pt-10"><div className="mb-6"><p className="eyebrow">Một góc DAT music center</p><h2 id="about-gallery-heading" className="text-2xl font-medium tracking-tight">Không gian trung tâm</h2></div><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">{photos.slice(1).map(photo => <figure key={photo._id}><AboutImage src={photo.image} alt={photo.caption} className="aspect-[3/2] rounded-lg" /><figcaption className="text-sm text-slate-600 mt-3 break-words">{photo.caption}</figcaption></figure>)}</div></section>}
          <section aria-labelledby="about-team-heading" className="mt-12 sm:mt-16 border-t border-border pt-10 sm:pt-12">
            <div className="max-w-3xl mb-9"><p className="eyebrow">Những người đồng hành</p><h2 id="about-team-heading" className="editorial-heading text-3xl sm:text-[40px] break-words [overflow-wrap:anywhere]">{settings.teamTitle}</h2>{settings.teamIntroduction && <p className="text-sm text-slate-600 whitespace-pre-line break-words [overflow-wrap:anywhere] leading-relaxed mt-5">{settings.teamIntroduction}</p>}</div>
            {!instructors.length ? <p className="py-8 border-y border-border text-sm text-slate-500">Thông tin giảng viên đang được cập nhật.</p> : <div className="grid lg:grid-cols-2 gap-x-12 gap-y-10">{instructors.map(person => <article key={person._id} data-about-instructor className="grid sm:grid-cols-[160px_minmax(0,1fr)] gap-5 sm:gap-6 items-start"><AboutImage src={person.image} sizes="(min-width: 640px) 160px, 256px" alt={`Giảng viên ${person.name}`} className="aspect-[4/5] rounded-lg w-full max-w-64 sm:max-w-none" /><div><h3 className="text-xl font-medium tracking-tight break-words [overflow-wrap:anywhere]">{person.name}</h3>{person.specialty && <p className="text-xs font-medium text-primary mt-2 break-words">{person.specialty}</p>}<p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line break-words [overflow-wrap:anywhere] mt-4">{person.biography}</p></div></article>)}</div>}
          </section>
          <section className="mt-14 border-t border-border pt-9 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6"><div><p className="eyebrow">Bắt đầu hành trình của bạn</p><h2 className="text-xl sm:text-2xl font-medium tracking-tight">Cùng tìm cách học phù hợp với bạn.</h2><p className="text-sm text-slate-500 mt-2">Trao đổi với trung tâm về mục tiêu và lịch học của bạn.</p></div><Link to="/contact" className="link-button link-button-secondary shrink-0">Nhắn tin tư vấn <ArrowUpRight size={16} /></Link></section>
        </>}
  </div>;
}
