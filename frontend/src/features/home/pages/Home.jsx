import { Link } from 'react-router-dom';
import { ArrowUpRight, ArrowRight } from 'lucide-react';
import { Card, Skeleton } from '../../../components/ui/index.jsx';
import CourseCard from '../../courses/components/CourseCard.jsx';
import SEO from '../../../components/SEO.jsx';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { courseService } from '../../courses/api/course.js';
import homeGuitarIllustration from '../../../assets/illustrations/home-hero-guitar.svg';
const loadCourses = config => courseService.getAll({ page: 1, limit: 3 }, config);

export default function HomeExperience() {
  const { data, loading, error } = useRemoteData('home-courses', loadCourses);
  const courses = data?.courses || (Array.isArray(data) ? data : []);
  return <>
    <SEO path="/" />
    <section className="page-shell !py-8 sm:!py-12 lg:!py-16">
      <div className="grid lg:grid-cols-[1.1fr_1fr] gap-10 lg:gap-16 items-center">
        <div className="py-3 lg:py-8">
          <p className="eyebrow !mb-6">DAT music center · Không gian âm nhạc của bạn</p>
          <h1 className="editorial-heading text-[44px] sm:text-[58px] xl:text-[68px]">Chơi guitar.<br /><span className="text-primary">Theo cách của bạn.</span></h1>
          <p className="text-slate-600 text-[15px] sm:text-base mt-7 leading-relaxed max-w-md">Từ hợp âm đầu tiên đến bài hát bạn yêu. Tìm một cách học phù hợp, dành thời gian cho âm nhạc và tiến bộ mỗi ngày.</p>
          <div className="flex flex-wrap gap-3 mt-8"><Link to="/courses" className="link-button">Khám phá khóa học <ArrowUpRight size={17} /></Link><Link to="/contact" className="link-button link-button-secondary">Trao đổi với trung tâm</Link></div>
          <p className="mt-8 pt-5 border-t border-border text-xs text-slate-500 max-w-md">Tự học qua video · Học 1 kèm 1 · Học cùng lớp</p>
        </div>
        <figure className="flex items-center justify-center">
          <img src={homeGuitarIllustration} width="600" height="640" fetchPriority="high" alt="Minh họa đàn guitar mộc sáu dây và những đường cong gợi giai điệu" className="w-full max-w-[550px] h-auto max-h-[420px] sm:max-h-[500px] lg:max-h-[570px] object-contain" />
        </figure>
      </div>
    </section>
    <section className="bg-surface-muted border-y border-border">
      <div className="page-shell grid lg:grid-cols-[.8fr_1.3fr] gap-8 lg:gap-20 !py-12 sm:!py-16">
        <div><p className="eyebrow">Học theo nhịp của bạn</p><h2 className="editorial-heading text-3xl sm:text-[38px] max-w-sm">Có một cách học<br className="hidden sm:block" /> dành cho bạn.</h2><p className="text-sm text-slate-500 mt-5 max-w-xs">Chọn hình thức phù hợp với thời gian, mục tiêu và cách bạn muốn học.</p></div>
        <div className="divide-y divide-border">{[
          { title: 'Tự học với video', text: 'Chủ động thời gian, xem lại bài giảng và thực hành với tài liệu có sẵn.', to: '/courses', link: 'Tìm khóa tự học' },
          { title: 'Học cùng giảng viên', text: 'Online 1 kèm 1, theo lớp hoặc tại trung tâm. Trao đổi để được tư vấn lịch học.', to: '/courses', link: 'Chọn khóa để tư vấn' },
          { title: 'Chơi bài hát bạn thích', text: 'Tab, bản nhạc và video đánh mẫu được gửi qua email. Mua ngay, không cần tài khoản.', to: '/tabs', link: 'Xem tab & bản nhạc' },
        ].map((item, index) => <Link to={item.to} key={item.title} className="group flex items-start gap-4 sm:gap-6 py-6 first:pt-0 last:pb-0">
          <span className="text-xs text-slate-500 pt-1 tabular-nums">0{index + 1}</span><div className="flex-1"><h3 className="text-lg font-medium group-hover:text-primary">{item.title}</h3><p className="text-sm text-slate-500 mt-2 max-w-lg">{item.text}</p><span className="inline-block text-xs font-medium text-primary mt-3">{item.link}</span></div><ArrowUpRight className="shrink-0 text-slate-500 group-hover:text-primary" size={20} strokeWidth={1.5} />
        </Link>)}</div>
      </div>
    </section>
    <section className="page-shell !py-12 sm:!py-20">
      <div className="flex flex-wrap items-end justify-between gap-5 mb-8"><div><p className="eyebrow">Chọn bước khởi đầu</p><h2 className="editorial-heading text-3xl sm:text-[38px]">Khóa học dành cho bạn</h2></div><Link to="/courses" className="inline-flex items-center gap-2 text-sm font-medium text-primary py-2">Xem tất cả khóa học <ArrowRight size={16} /></Link></div>
      {loading ? <div className="grid md:grid-cols-3 gap-5">{[1, 2, 3].map(i => <Skeleton key={i} className="h-80" />)}</div> : error ? <Card className="p-6"><p className="text-slate-600">Danh sách khóa học tạm thời chưa tải được.</p><Link to="/courses" className="text-primary font-medium">Mở trang khóa học</Link></Card> : !courses.length ? <Card className="p-8 text-slate-500">Các khóa học đang được chuẩn bị. Bạn có thể khám phá tab và bản nhạc trong thời gian chờ.</Card> : <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">{courses.slice(0, 3).map(course => <CourseCard key={course._id} course={course} />)}</div>}
    </section>
    <section className="border-t border-border"><div className="page-shell !py-12 flex flex-col sm:flex-row gap-6 items-start sm:items-center justify-between"><div><p className="eyebrow">Bạn chưa biết bắt đầu từ đâu?</p><h2 className="text-xl sm:text-2xl font-medium tracking-tight">Cùng tìm cách học phù hợp với bạn.</h2></div><Link to="/contact" className="link-button link-button-secondary shrink-0">Nhắn tin với trung tâm <ArrowUpRight size={16} /></Link></div></section>
  </>;
}
