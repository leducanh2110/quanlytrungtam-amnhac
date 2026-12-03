import { useCallback, useState } from 'react';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { Link, useParams } from 'react-router-dom';
import { courseService } from '../api/course.js';
import { learningPathService } from '../api/learningPath.js';
import { Button, Card, Skeleton } from '../../../components/ui/index.jsx';
import AddToCartButton from '../../cart/components/AddToCartButton.jsx';
import SEO from '../../../components/SEO.jsx';
import CourseImage from '../components/CourseImage.jsx';
import PublicCourseTrial from '../components/PublicCourseTrial.jsx';
import CourseInstructor from '../components/CourseInstructor.jsx';

export default function OnlineCourseDetail() {
  const { slug } = useParams();
  const [courseRetry, setCourseRetry] = useState(0);
  const fetchCourse = useCallback(config => courseService.getById(slug, config), [slug]);
  const courseResult = useRemoteData(`${slug}:${courseRetry}`, fetchCourse);
  const course = courseResult.data;
  const fetchPath = useCallback(config => learningPathService.getByCourse(course?._id, config), [course?._id]);
  const pathResult = useRemoteData(course?._id, fetchPath, !!course);
  const paths = pathResult.data?.learningPaths || [];

  if (courseResult.loading) return <><SEO title="Thông tin khóa học | DAT Music Center" fallback /><div role="status" aria-label="Đang tải thông tin khóa học" aria-busy="true"><Skeleton className="h-80 max-w-5xl mx-auto my-10" /></div></>;
  if (!course) return <div className="text-center p-12 space-y-4"><SEO title="Không thể tải khóa học | DAT Music Center" noindex /><p>{courseResult.error || 'Không tìm thấy khóa học.'}</p><Button variant="secondary" onClick={() => setCourseRetry(value => value + 1)}>Tải lại khóa học</Button></div>;
  const available = (course.onlineFormats || ['self_paced']).includes('self_paced');
  return <div className="page-shell space-y-8">
    <SEO title={`${course.title} | DAT Music Center`} description={course.description?.trim() || `Xem nội dung khóa ${course.title} và tự học qua video, tài liệu tại DAT Music Center.`} path={`/courses/${course.slug || course._id}`} image={course.image} course={course} />
    <Link to="/courses" className="text-sm font-medium text-blue-600">Danh sách khóa học</Link>
    {course.image && <CourseImage src={course.image} title={course.title} loading="eager" sizes="(min-width: 1280px) 1280px, 100vw" className="aspect-[21/9] max-h-96 rounded-lg border border-border" />}
    <div className="border-b border-border pb-8 pt-3 grid lg:grid-cols-[1fr_320px] items-start gap-8 lg:gap-16"><div><p className="eyebrow">{course.category?.name || 'DAT Music Center'} · {course.duration || 'Lộ trình linh hoạt'}</p><h1 className="editorial-heading text-4xl sm:text-5xl">{course.title}</h1><p className="text-slate-500 mt-5">Tự học theo tiến độ của bạn với video và tài liệu.</p></div><div className="bg-surface-muted border border-border rounded-lg p-6"><p className="text-sm text-slate-500">{available ? 'Giá tự học video / tài liệu' : 'Khóa học tự học'}</p><p className="text-3xl font-semibold mt-2">{available ? `${Number(course.price || 0).toLocaleString('vi-VN')}đ` : 'Hiện chưa mở bán'}</p>{available && <AddToCartButton course={course} className="mt-5 w-full" />}</div></div>
    <PublicCourseTrial key={course._id} courseId={course._id} />
    <Card className="p-6 !bg-transparent !border-0 !p-0"><h2 className="text-xl font-semibold mb-3">Về khóa học</h2><p className="whitespace-pre-wrap text-gray-600">{course.description}</p></Card>
    <CourseInstructor profile={course.instructorProfile} teacherName={course.teacherName} />
    {paths.map(path => <Card key={path._id} className="p-6 space-y-4"><h2 className="text-xl font-semibold">{path.title}</h2>{path.topics?.map(topic => <div key={topic._id} className="border-l-2 border-blue-200 pl-4"><h3 className="font-semibold">Tuần {topic.weekNumber}: {topic.title}</h3><p className="text-sm text-gray-500">{topic.description}</p></div>)}</Card>)}
    <Link className="inline-block font-medium text-primary underline" to="/contact">Nhắn tin với trung tâm</Link>
  </div>;
}
