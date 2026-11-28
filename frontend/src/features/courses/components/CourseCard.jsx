import { Link } from 'react-router-dom';
import { Clock, Video, Users, ArrowUpRight } from 'lucide-react';
import { Badge, Card } from '../../../components/ui/index.jsx';
import AddToCartButton from '../../cart/components/AddToCartButton.jsx';
import CourseImage from './CourseImage.jsx';

export default function CourseCard({ course, priority = false }) {
  const selfPaced = (course.onlineFormats || ['self_paced']).includes('self_paced');
  const detailUrl = `/courses/${course.slug || course._id}`;
  return <Card hover className="h-full flex flex-col overflow-hidden">
    <Link to={detailUrl} aria-label={`Xem khóa học ${course.title}`}><CourseImage src={course.image} title={course.title} loading={priority ? 'eager' : 'lazy'} className="aspect-video border-b border-border" /></Link>
    <div className="p-5 sm:p-6 flex flex-1 flex-col">
    <div className="flex justify-between items-center gap-3 pb-5 mb-5 border-b border-border"><span className="text-[10px] font-medium tracking-widest uppercase text-primary">{course.category?.name || 'DAT music center'}</span>
      <Link to={detailUrl} aria-label={`Xem chi tiết khóa học ${course.title}`} title={`Xem chi tiết: ${course.title}`} className="icon-motion inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-primary-light hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><ArrowUpRight size={18} strokeWidth={1.4} aria-hidden="true" /></Link>
    </div>
    <div className="flex-1 flex flex-col gap-4">
      <div><Link className="text-xl leading-snug font-medium tracking-tight text-slate-900 hover:text-primary" to={`/courses/${course.slug || course._id}`}>{course.title}</Link><p className="text-sm text-slate-500 mt-3 line-clamp-2">{course.description || 'Khám phá nội dung và chọn hình thức học phù hợp với bạn.'}</p></div>
      <div className="flex flex-wrap gap-3 text-xs text-slate-500">{course.duration && <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" />{course.duration}</span>}{course.teacherName && <span>GV: {course.teacherName}</span>}</div>
      <div className="flex flex-wrap gap-2">{(course.onlineFormats || []).includes('self_paced') && <Badge><Video className="w-3 h-3 mr-1" />Video & tài liệu</Badge>}{(course.onlineFormats || []).some(f => f !== 'self_paced') && <Badge><Users className="w-3 h-3 mr-1" />Học cùng giảng viên</Badge>}</div>
      <div className="mt-auto border-t border-border pt-5"><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-xl font-semibold tracking-tight">{selfPaced ? course.price ? `${course.price.toLocaleString('vi-VN')}đ` : 'Miễn phí' : 'Học phí tháng'}</strong><Link to={`/courses/${course.slug || course._id}`} className="text-xs font-medium text-primary py-2">Xem chi tiết →</Link></div><p className="text-[11px] text-slate-500 mt-1">{selfPaced ? 'Giá video / tài liệu · Lớp có giảng viên đóng theo tháng' : 'Admin thông báo số tiền và hạn nộp'}</p></div>
      <AddToCartButton course={course} className="w-full" />
    </div>
    </div>
  </Card>;
}
