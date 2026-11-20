import { Link } from 'react-router-dom';
import { ArrowUpRight, UserRound } from 'lucide-react';
import AboutImage from '../../about/components/AboutImage.jsx';

export default function CourseInstructor({ profile, teacherName }) {
  const name = profile?.name || teacherName;
  if (!name) return null;
  return <section id="course-instructor" aria-labelledby="course-instructor-heading" className="scroll-mt-28 border-y border-border py-8 sm:py-10">
    <div className="mb-6"><p className="eyebrow">Người đồng hành cùng bạn</p><h2 id="course-instructor-heading" className="text-2xl font-semibold">Giảng viên của khóa học</h2></div>
    <article data-course-instructor={profile?._id || ''} className="grid sm:grid-cols-[180px_minmax(0,1fr)] lg:grid-cols-[220px_minmax(0,1fr)] gap-6 sm:gap-8 items-start rounded-lg border border-border bg-white p-5 sm:p-7">
      {profile ? <AboutImage src={profile.image} alt={`Giảng viên ${name}`} className="aspect-[4/5] w-full max-w-64 sm:max-w-none rounded-lg" />
        : <div aria-hidden="true" className="rounded-lg bg-surface-muted flex items-center justify-center w-20 h-20"><UserRound className="h-9 w-9 text-primary" /></div>}
      <div className="min-w-0">
        <h3 className="text-xl sm:text-2xl font-semibold tracking-tight break-words [overflow-wrap:anywhere]">{name}</h3>
        {profile?.specialty && <p className="text-sm font-medium text-primary mt-2 break-words [overflow-wrap:anywhere]">{profile.specialty}</p>}
        <p className="mt-4 text-sm sm:text-base leading-relaxed text-gray-600 whitespace-pre-line break-words [overflow-wrap:anywhere]">{profile?.biography || 'Thông tin giới thiệu của giảng viên đang được cập nhật.'}</p>
        <Link to="/about" className="inline-flex items-center gap-2 py-3 mt-4 text-sm font-medium text-primary underline underline-offset-4">Tìm hiểu đội ngũ giảng viên<ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" /></Link>
      </div>
    </article>
  </section>;
}
