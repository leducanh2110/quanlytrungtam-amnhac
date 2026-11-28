import { useCallback, useEffect, useState } from 'react';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { courseService } from '../api/course.js';
import { onlineService } from '../../enrollments/api/online.js';
import { classService } from '../../classes/api/class.js';
import { userService } from '../../users/api/user.js';
import { enrollmentService } from '../../enrollments/api/enrollment.js';
import { learningPathService } from '../api/learningPath.js';
import { useAuth } from '../../auth/context.js';
import { Button, Card, Input, Modal, Skeleton } from '../../../components/ui/index.jsx';
import { Video, UserRound, MessagesSquare } from 'lucide-react';
import AddToCartButton from '../../cart/components/AddToCartButton.jsx';
import SEO from '../../../components/SEO.jsx';
import CourseImage from '../components/CourseImage.jsx';
import PublicCourseTrial from '../components/PublicCourseTrial.jsx';
import CourseInstructor from '../components/CourseInstructor.jsx';

const formats = [
  { value: 'self_paced', title: 'Video & tài liệu có sẵn', icon: Video, description: 'Học theo nhịp độ của bạn. Thanh toán QR, nhận mã qua email và mở bài học ngay.' },
  { value: 'one_to_one', title: 'Online 1 kèm 1', icon: UserRound, description: 'Học trực tiếp với giảng viên qua phòng học online. Admin sẽ trao đổi để sắp xếp lịch riêng.' },
  { value: 'group', title: 'Lớp học online', icon: MessagesSquare, description: 'Nhắn tin với admin để được tư vấn lộ trình, lịch học và xếp lớp phù hợp trước khi thanh toán.' },
];

export default function OnlineCourseDetail() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const requestedFormat = searchParams.get('format');
  const navigate = useNavigate();
  const { isAuthenticated, isCustomer, refreshLearningAccess } = useAuth();
  const [courseRetry, setCourseRetry] = useState(0);
  const fetchCourse = useCallback(config => courseService.getById(slug, config), [slug]);
  const courseResult = useRemoteData(`${slug}:${courseRetry}`, fetchCourse);
  const course = courseResult.data;
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [classId, setClassId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [preferredTime, setPreferredTime] = useState('');
  const [choiceRetry, setChoiceRetry] = useState(0);
  const fetchPath = useCallback(config => learningPathService.getByCourse(course?._id, config), [course?._id]);
  const pathResult = useRemoteData(course?._id, fetchPath, !!course);
  const paths = pathResult.data?.learningPaths || [];
  const fetchChoices = useCallback(config => selected === 'offline_class'
    ? classService.getByCourse(course?._id, config) : userService.getTeachersPublic(config), [course?._id, selected]);
  const choices = useRemoteData(`${course?._id}:${selected}:${choiceRetry}`, fetchChoices, !!course && !!selected?.startsWith('offline'));
  const classes = choices.data?.classes || [], teachers = choices.data?.teachers || [];

  useEffect(() => {
    setError(''); setSelected(null); setClassId(''); setTeacherId(''); setMessage('');
  }, [slug]);
  useEffect(() => {
    if (course && [...(course.onlineFormats || []), 'offline_class', 'offline_1v1'].includes(requestedFormat)) setSelected(requestedFormat);
  }, [course, requestedFormat]);

  const start = value => {
    if (!isAuthenticated) return navigate('/login', { state: { from: `/courses/${course.slug || course._id}` } });
    if (!isCustomer) return setError('Vui lòng dùng tài khoản mua khóa học để đăng ký.');
    setError(''); setSelected(value); setMessage('');
  };
  const submit = async event => {
    event.preventDefault();
    if (!selected) return;
    if (!isAuthenticated) return navigate('/login', { state: { from: `/courses/${course.slug || course._id}?format=${selected}` } });
    if (!isCustomer) return setError('Vui lòng dùng tài khoản mua khóa học để đăng ký.');
    setBusy(true); setError('');
    try {
      if (selected.startsWith('offline')) {
        await enrollmentService.request({ courseId: course._id, type: selected, classId, teacherId, preferredTime });
        await refreshLearningAccess();
        setSelected(null); navigate('/student/classes');
      } else {
        const { data } = await onlineService.request({ courseId: course._id, format: selected, message });
        await refreshLearningAccess();
        navigate(selected === 'self_paced' ? `/student/orders?enrollment=${data._id}` : `/consultations?view=classes&enrollment=${data._id}`);
      }
    } catch (err) { setError(err.response?.data?.message || 'Không thể đăng ký. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };

  if (courseResult.loading) return <><SEO title="Thông tin khóa học | DAT music center" /><div role="status" aria-label="Đang tải thông tin khóa học" aria-busy="true"><Skeleton className="h-80 max-w-5xl mx-auto my-10" /></div></>;
  if (!course) return <div className="text-center p-12 space-y-4"><SEO title="Không thể tải khóa học | DAT music center" noindex /><p>{courseResult.error || 'Không tìm thấy khóa học.'}</p><Button variant="secondary" onClick={() => setCourseRetry(value => value + 1)}>Tải lại khóa học</Button></div>;
  return <div className="page-shell space-y-8">
    <SEO title={`${course.title} | DAT music center`} description={course.description || undefined} path={`/courses/${course.slug || course._id}`} image={course.image} course={course} />
    <Link to="/courses" className="text-sm font-medium text-blue-600">Danh sách khóa học</Link>
    {course.image && <CourseImage src={course.image} title={course.title} loading="eager" sizes="(min-width: 1280px) 1280px, 100vw" className="aspect-[21/9] max-h-96 rounded-lg border border-border" />}
    <div className="border-b border-border pb-8 pt-3 grid lg:grid-cols-[1fr_320px] items-start gap-8 lg:gap-16"><div><p className="eyebrow">{course.category?.name || 'DAT music center'} · {course.duration || 'Lộ trình linh hoạt'}</p><h1 className="editorial-heading text-4xl sm:text-5xl">{course.title}</h1><p className="text-slate-500 mt-5">Chọn nội dung bạn thích, học theo cách phù hợp với bạn.</p></div><div className="bg-surface-muted border border-border rounded-lg p-6"><p className="text-sm text-slate-500">{course.onlineFormats?.includes('self_paced') ? 'Giá tự học video / tài liệu' : 'Học phí theo tháng'}</p><p className="text-3xl font-semibold mt-2">{course.onlineFormats?.includes('self_paced') ? `${Number(course.price || 0).toLocaleString('vi-VN')}đ` : 'Admin thông báo'}</p><a href="#study-formats" className="link-button mt-5 w-full">Chọn hình thức học</a></div></div>
    {error && <p role="alert" className="text-red-600">{error}</p>}
    <PublicCourseTrial key={course._id} courseId={course._id} />
    <Card className="p-6 !bg-transparent !border-0 !p-0"><h2 className="text-xl font-semibold mb-3">Về khóa học</h2><p className="whitespace-pre-wrap text-gray-600">{course.description}</p></Card>
    <CourseInstructor profile={course.instructorProfile} teacherName={course.teacherName} />
    {paths.map(path => <Card key={path._id} className="p-6 space-y-4"><h2 className="text-xl font-semibold">{path.title}</h2>{path.topics?.map(topic => <div key={topic._id} className="border-l-2 border-blue-200 pl-4"><h3 className="font-semibold">Tuần {topic.weekNumber}: {topic.title}</h3><p className="text-sm text-gray-500">{topic.description}</p></div>)}</Card>)}
    <div id="study-formats"><h2 className="text-2xl font-semibold mb-5">Chọn cách học online</h2>
      <div className="grid md:grid-cols-3 gap-5">{formats.filter(f => (course.onlineFormats || formats.map(x => x.value)).includes(f.value)).map(f => <Card key={f.value} className="p-5 sm:p-6 flex flex-col gap-4">
        <f.icon className="text-primary w-6 h-6" /><h3 className="text-xl font-semibold">{f.title}</h3><p className="text-sm text-gray-600 flex-1">{f.description}</p>
        {f.value === 'self_paced' ? <AddToCartButton course={course} studyFormat="self_paced" className="w-full" /> : <Button onClick={() => start(f.value)}>{f.value === 'group' ? 'Nhắn tin tư vấn' : 'Đăng ký học 1 kèm 1'}</Button>}
      </Card>)}</div>
    </div>
    <Card className="p-6"><h2 className="text-xl font-semibold mb-3">Học tại trung tâm</h2><p className="text-gray-500 mb-4">Đăng ký lớp offline hoặc học riêng để admin tư vấn.</p><div className="flex flex-wrap gap-3"><Button variant="outline" onClick={() => start('offline_class')}>Lớp offline</Button><Button variant="outline" onClick={() => start('offline_1v1')}>Offline 1 kèm 1</Button></div></Card>
    <Modal isOpen={!!selected} onClose={() => !busy && setSelected(null)} title="Đăng ký khóa học">
      <form onSubmit={submit} className="space-y-4">
        <p className="font-medium">{course.title}</p>
        {choices.loading && <p role="status" className="text-sm text-slate-500">Đang tải lựa chọn đăng ký...</p>}
        {choices.error && <div role="alert" className="text-red-600 text-sm"><p>{choices.error}</p><Button variant="secondary" size="sm" onClick={() => setChoiceRetry(value => value + 1)}>Tải lại lựa chọn</Button></div>}
        {selected === 'offline_class' && <label className="block">Chọn lớp<select required className="block border rounded-lg p-3 w-full mt-2" value={classId} onChange={e => setClassId(e.target.value)}><option value="">Chọn lớp còn chỗ</option>{classes.filter(c => c.status !== 'finished' && c.studentCount < c.maxStudents).map(c => <option key={c._id} value={c._id}>{c.name}</option>)}</select></label>}
        {selected === 'offline_1v1' && <><label className="block">Giảng viên<select required className="block border rounded-lg p-3 w-full mt-2" value={teacherId} onChange={e => setTeacherId(e.target.value)}><option value="">Chọn giảng viên</option>{teachers.map(t => <option key={t._id} value={t._id}>{t.name}</option>)}</select></label><Input label="Lịch rảnh" required value={preferredTime} onChange={e => setPreferredTime(e.target.value)} /></>}
        {selected && !selected.startsWith('offline') && <>
          <p className="text-sm text-gray-500">{selected === 'self_paced' ? 'Bạn sẽ nhận mã tham gia qua email sau khi hệ thống xác nhận chuyển khoản.' : 'Admin tư vấn, xếp lịch và gửi thông báo học phí theo tháng. Thanh toán QR trong mục Học phí hàng tháng, không thanh toán trọn khóa.'}</p>
          {selected !== 'self_paced' && <label className="block text-sm">Nhu cầu / lịch rảnh của bạn<textarea required={selected === 'group'} maxLength={2000} value={message} onChange={e => setMessage(e.target.value)} className="border rounded-lg p-3 w-full mt-2" rows={4} placeholder="Mình muốn học buổi tối, trình độ mới bắt đầu..." /></label>}
        </>}
        {error && <p role="alert" className="text-red-600">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t pt-4"><Button disabled={busy} variant="secondary" onClick={() => setSelected(null)}>Quay lại</Button><Button type="submit" loading={busy} disabled={choices.loading || !!choices.error}>{!isAuthenticated ? 'Đăng nhập để tiếp tục' : selected === 'group' ? 'Gửi tin nhắn cho admin' : selected?.startsWith('offline') ? 'Gửi đăng ký' : selected === 'one_to_one' ? 'Gửi đăng ký học theo tháng' : 'Tiếp tục thanh toán'}</Button></div>
      </form>
    </Modal>
  </div>;
}
