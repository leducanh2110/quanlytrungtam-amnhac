import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock3, GraduationCap, MapPin, Search, Video } from 'lucide-react';
import { Badge, Button, Card, Input } from '../../../components/ui/index.jsx';
import { classService } from '../api/class.js';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { matchesSearch } from '../../../utils/search.js';

const days = [['Monday', 'Thứ Hai'], ['Tuesday', 'Thứ Ba'], ['Wednesday', 'Thứ Tư'], ['Thursday', 'Thứ Năm'], ['Friday', 'Thứ Sáu'], ['Saturday', 'Thứ Bảy'], ['Sunday', 'Chủ nhật']];
const dayName = value => days.find(([key]) => key === value)?.[1] || value;
const labels = { online_group: 'Lớp online', online_1v1: 'Online 1 kèm 1', offline_class: 'Lớp offline', offline_1v1: 'Offline 1 kèm 1', online: 'Lớp online' };
const status = { active: 'Đang học', upcoming: 'Sắp bắt đầu', finished: 'Đã kết thúc' };
function AccessNotice({ item }) {
  return item.tuitionBlocked ? <p className="rounded-xl bg-red-50 text-red-700 p-3 text-sm">Học phí quá hạn, quyền vào học đang tạm dừng. <Link className="underline font-semibold" to="/student/tuition">Thanh toán học phí</Link></p> : item.activationRequired ? <p className="rounded-xl bg-amber-50 text-amber-800 p-3 text-sm">Chờ hoàn tất học phí để mở quyền vào lớp. <Link className="underline font-semibold" to="/student/tuition">Kiểm tra học phí</Link></p> : null;
}
export default function MyClasses() {
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState('');
  const [view, setView] = useState('schedule');
  const result = useRemoteData(String(revision), classService.getMy);
  const classes = (result.data?.classes || []).filter(item => matchesSearch([item.name, item.course?.title, item.teacher?.name], search));
  const pending = result.data?.pendingEnrollments || [];
  const today = new Intl.DateTimeFormat('en', { weekday: 'long', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  return <div className="space-y-6">
    <PageHeader title={<>Lớp học của tôi</>} eyebrow={<>Lịch học & lớp học</>} description={<>Theo dõi lịch học hằng tuần, giảng viên, phòng học và lớp online của bạn.</>} />
    <Card className="p-4 sm:p-5 flex flex-wrap gap-3 items-end">
      <Input label="Tìm lớp học" aria-label="Tìm lớp học của tôi" type="search" icon={Search} maxLength={200} value={search} onChange={e => setSearch(e.target.value)} placeholder="Tên lớp, khóa học hoặc giảng viên..." containerClassName="flex-1 min-w-0 basis-60" />
      <Button variant="secondary" onClick={() => setRevision(value => value + 1)}>Tải lại lịch học</Button>
    </Card>
    <div role="group" aria-label="Cách xem lớp học" className="flex flex-wrap gap-2">{[['schedule', 'Lịch học hằng tuần'], ['classes', 'Danh sách lớp']].map(([key, title]) => <Button key={key} aria-pressed={view === key} variant={view === key ? 'primary' : 'secondary'} onClick={() => setView(key)}>{title}</Button>)}</div>
    {result.loading ? <p role="status">Đang tải lịch học...</p> : result.error ? <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{result.error}</p> : <>
      {!classes.length && <Card className="p-8 text-center text-slate-500">{search ? 'Không tìm thấy lớp phù hợp.' : 'Bạn chưa được xếp lớp. Admin sẽ cập nhật lịch học sau khi tư vấn.'}</Card>}
      {view === 'schedule' && !!classes.length && <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4" aria-label="Lịch học hằng tuần">
        {days.map(([day, title]) => {
          const sessions = classes.filter(item => item.status !== 'finished').flatMap(item => (item.schedule || []).filter(session => session.day === day).map((session, index) => ({ item, session, index }))).sort((a, b) => (a.session.time || '').localeCompare(b.session.time || ''));
          return <Card key={day} className={`p-4 space-y-4 min-h-32 ${today === day ? '!border-primary/40 !bg-primary-light/40' : ''}`}><h2 className="font-medium text-sm border-b border-border pb-3 flex flex-wrap justify-between gap-2">{title}{today === day && <Badge variant="primary">Hôm nay</Badge>}</h2>
            {!sessions.length ? <p className="text-sm text-slate-400">Không có lịch học</p> : sessions.map(({ item, session, index }) => <div key={`${item._id}-${index}`} className="border-l-2 border-primary/30 pl-3 py-2 space-y-2">
              <p className="font-semibold text-blue-700 flex items-center gap-2"><Clock3 className="w-4 h-4" />{session.time || 'Chờ cập nhật giờ'}</p><p className="font-medium break-words">{item.name}</p><p className="text-sm text-slate-500">{item.teacher?.name || 'Chờ phân công giảng viên'}</p>
              <p className="text-sm text-slate-500 flex items-start gap-2"><MapPin className="w-4 h-4 shrink-0 mt-0.5" />{item.mode === 'online' ? 'Phòng học online' : session.room || 'Chờ cập nhật phòng học'}</p><AccessNotice item={item} />
              {item.mode === 'online' && item.meetingUrl && <a className="inline-flex items-center gap-2 text-sm text-blue-700 font-semibold underline" href={item.meetingUrl} target="_blank" rel="noreferrer"><Video className="w-4 h-4" />Vào phòng học</a>}
            </div>)}
          </Card>;
        })}
        {classes.some(item => !item.schedule?.length && item.status !== 'finished') && <Card className="p-4 text-sm text-amber-800 bg-amber-50">Một số lớp đang chờ cập nhật lịch. Xem trong Danh sách lớp hoặc nhắn admin.</Card>}
      </div>}
      {view === 'classes' && <div className="grid lg:grid-cols-2 gap-5">{classes.map(item => <Card key={item._id} className="p-5 space-y-3">
        <div className="flex flex-wrap justify-between gap-2"><h2 className="text-lg font-semibold break-words">{item.name}</h2><Badge variant={item.status === 'active' ? 'success' : 'default'}>{status[item.status] || 'Đang cập nhật'}</Badge></div>
        <p className="text-sm text-blue-700">{labels[item.enrollmentType] || (item.mode === 'online' ? 'Online' : 'Offline')} · {item.course?.title || 'Khóa học đã ngừng cung cấp'}</p>
        <p className="text-sm text-slate-600 flex gap-2"><GraduationCap className="w-4 h-4" />{item.teacher?.name || 'Chờ phân công giảng viên'}</p>
        {(item.schedule || []).map((session, index) => <p key={index} className="text-sm text-slate-600 flex gap-2"><CalendarDays className="w-4 h-4 shrink-0" />{dayName(session.day)} · {session.time || 'Chờ cập nhật giờ'}{session.room && item.mode !== 'online' ? ` · ${session.room}` : ''}</p>)}
        {!item.schedule?.length && <p className="text-sm text-slate-500">Admin đang cập nhật lịch học.</p>}<AccessNotice item={item} />
        <div className="flex flex-wrap gap-3 text-sm">{item.meetingUrl && <a className="text-blue-700 underline font-semibold" href={item.meetingUrl} target="_blank" rel="noreferrer">Vào phòng học online</a>}{item.canAccessLearning && <Link className="text-blue-700 underline" to="/student/assignments">Xem bài tập</Link>}<Link className="text-blue-700 underline" to="/consultations">Nhắn admin</Link></div>
      </Card>)}</div>}
      {!!pending.length && <section aria-label="Đăng ký đang chờ xếp lớp" className="space-y-3"><h2 className="text-xl font-semibold">Đăng ký đang chờ xếp lớp</h2>{pending.map(item => <Card key={item._id} className="p-5 space-y-2"><h3 className="font-semibold">{item.course?.title || 'Khóa học đã ngừng cung cấp'}</h3><p className="text-sm text-slate-500">{labels[item.enrollmentType]} · {item.status === 'pending' ? 'Chờ admin duyệt/tư vấn' : 'Chờ admin hoàn tất xếp lớp'}</p>{item.className && <p className="text-sm">Lớp đăng ký: {item.className}</p>}{item.teacher?.name && <p className="text-sm">Giảng viên đăng ký: {item.teacher.name}</p>}{item.preferredTime && <p className="text-sm">Lịch mong muốn: {item.preferredTime}</p>}<Link className="inline-block text-sm text-blue-700 underline" to={['online_group', 'online_1v1'].includes(item.enrollmentType) ? `/consultations?view=classes&enrollment=${item._id}` : '/consultations'}>Trao đổi lịch học với admin</Link></Card>)}</section>}
    </>}
  </div>;
}
