import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useState } from 'react';
import { Card, Badge, Button, Input, Modal, Skeleton } from '../../../components/ui/index.jsx';
import { classService } from '../api/class.js';
import { Users, Clock3, MapPin, Video, Search, RefreshCw } from 'lucide-react';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { matchesSearch } from '../../../utils/search.js';

const dayNames = { Monday: 'Thứ Hai', Tuesday: 'Thứ Ba', Wednesday: 'Thứ Tư', Thursday: 'Thứ Năm', Friday: 'Thứ Sáu', Saturday: 'Thứ Bảy', Sunday: 'Chủ nhật' };
const statusMap = { active: { label: 'Đang dạy', variant: 'success' }, upcoming: { label: 'Sắp tới', variant: 'warning' }, finished: { label: 'Kết thúc', variant: 'default' } };
const studentsOf = cls => (cls?.students || []).filter(student => student && typeof student === 'object');

function ClassSchedule({ cls }) {
  return <section className="rounded-lg bg-surface-muted p-4 space-y-3">
    <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Lịch học & phòng học</h3>
    {cls.schedule?.length ? <ul className="divide-y divide-border">
      {cls.schedule.map((session, index) => <li key={session._id || index} className="py-3 first:pt-0 last:pb-0 space-y-2 text-sm">
        <p className="flex items-start gap-2 text-gray-800">
          <Clock3 aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{dayNames[session.day] || session.day || 'Chờ cập nhật ngày'} · {session.time || 'Chờ cập nhật giờ'}</span>
        </p>
        <p className="flex items-start gap-2 text-gray-500">
          <MapPin aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words min-w-0">{session.room || (cls.mode === 'online' ? 'Phòng học online' : 'Chờ cập nhật phòng học')}</span>
        </p>
      </li>)}
    </ul> : <p className="text-sm text-gray-500">Chưa có lịch học. Admin sẽ cập nhật lịch và phòng học.</p>}
  </section>;
}

function StudentContacts({ student }) {
  return <>
    <div className="min-w-0">
      <dt className="text-xs text-gray-500 mb-1 sm:sr-only">Email</dt>
      <dd className="break-all">{student.email || <span className="text-gray-400">Chưa có email</span>}</dd>
    </div>
    <div className="min-w-0">
      <dt className="text-xs text-gray-500 mb-1 sm:sr-only">Số điện thoại</dt>
      <dd className="break-all">{student.phoneNumber || <span className="text-gray-400">Chưa có số điện thoại</span>}</dd>
    </div>
  </>;
}

export default function TeacherClasses() {
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const result = useRemoteData(String(revision), classService.getTeaching, true, 'Không thể tải lớp đang dạy. Vui lòng thử lại.');
  const classes = result.data?.classes || [];
  const selectedClass = classes.find(cls => cls._id === selectedId);
  const students = studentsOf(selectedClass);
  const filteredStudents = students.filter(student => matchesSearch([student.name, student.email, student.phoneNumber], search));
  const reload = () => { setSelectedId(''); setRevision(value => value + 1); };

  return (
    <div>
      <PageHeader title="Lớp đang dạy" description="Theo dõi lịch dạy, phòng học và danh sách học viên của từng lớp."
        actions={<Button variant="secondary" icon={RefreshCw} onClick={reload} disabled={result.loading}>Tải lại danh sách</Button>} />

      {result.loading ? (
        <div role="status" aria-label="Đang tải lớp đang dạy" className="grid lg:grid-cols-2 gap-5">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-64" />)}</div>
      ) : result.error ? (
        <Card className="p-6 space-y-4">
          <p role="alert" className="text-red-700">{result.error}</p>
          <Button variant="secondary" onClick={reload}>Thử lại</Button>
        </Card>
      ) : classes.length === 0 ? (
        <Card className="p-8 text-center text-gray-500">Bạn chưa được phân công lớp nào.</Card>
      ) : (
        <>
          <p className="text-sm text-gray-500 mb-4">{classes.length} lớp được phân công</p>
          <div className="grid lg:grid-cols-2 gap-5 items-start">
            {classes.map(cls => <Card key={cls._id} data-teaching-class={cls._id} className="p-5 sm:p-6 min-w-0 space-y-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h2 className="font-semibold text-lg text-gray-900 break-words min-w-0">{cls.name}</h2>
                  <Badge variant={statusMap[cls.status]?.variant}>{statusMap[cls.status]?.label || 'Đang cập nhật'}</Badge>
                </div>
                <p className="text-sm text-primary font-medium break-words">{cls.course?.title || 'Khóa học đã ngừng cung cấp'}</p>
                <div className="flex flex-wrap items-center gap-3 text-sm text-gray-500">
                  <Badge>{cls.mode === 'online' ? 'Lớp online' : 'Lớp tại trung tâm'}</Badge>
                  <span className="flex items-center gap-1.5"><Users aria-hidden="true" className="w-4 h-4" />{studentsOf(cls).length} học viên</span>
                </div>
              </div>
              <ClassSchedule cls={cls} />
              {cls.mode === 'online' && (cls.meetingUrl
                ? <a href={cls.meetingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-primary text-sm font-medium underline underline-offset-4"><Video aria-hidden="true" className="w-4 h-4 shrink-0" />Mở phòng học online</a>
                : <p className="text-sm text-gray-500">Chờ admin cập nhật liên kết phòng học online.</p>)}
              <div className="pt-4 border-t border-border">
                <Button variant="secondary" icon={Users} className="w-full sm:w-auto" aria-haspopup="dialog"
                  onClick={() => { setSearch(''); setSelectedId(cls._id); }}>Danh sách học viên</Button>
              </div>
            </Card>)}
          </div>
        </>
      )}

      <Modal isOpen={!!selectedClass} onClose={() => setSelectedId('')} title="Danh sách học viên" size="xl">
        {selectedClass && <div className="space-y-5">
          <div className="space-y-1">
            <h3 className="font-semibold text-lg break-words">{selectedClass.name}</h3>
            <p className="text-sm text-gray-500 break-words">{selectedClass.course?.title || 'Khóa học đã ngừng cung cấp'} · {students.length} học viên</p>
          </div>
          {!!students.length && <Input label="Tìm học viên" aria-label="Tìm học viên trong lớp" type="search" icon={Search}
            placeholder="Họ tên, email hoặc số điện thoại..." maxLength={200} value={search} onChange={event => setSearch(event.target.value)} />}
          {!students.length ? <p className="rounded-lg bg-surface-muted p-6 text-center text-sm text-gray-500">Lớp chưa có học viên.</p>
            : !filteredStudents.length ? <p role="status" className="py-6 text-center text-sm text-gray-500">Không tìm thấy học viên phù hợp.</p>
              : <div className="rounded-lg border border-border overflow-hidden">
                <div aria-hidden="true" className="hidden sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)] gap-4 bg-surface-muted px-4 py-3 text-xs font-semibold text-gray-500">
                  <span>Họ tên</span><span>Email</span><span>Số điện thoại</span>
                </div>
                <ul aria-label="Học viên trong lớp" className="divide-y divide-border">
                  {filteredStudents.map(student => <li key={student._id} className="p-4 space-y-3 sm:space-y-0 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)] sm:gap-4 text-sm">
                    <p className="font-medium break-words min-w-0">{student.name || 'Chưa cập nhật họ tên'}</p>
                    <dl className="grid gap-3 sm:contents"><StudentContacts student={student} /></dl>
                  </li>)}
                </ul>
              </div>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p role="status" className="text-sm text-gray-500">{students.length ? `Hiển thị ${filteredStudents.length}/${students.length} học viên` : '0 học viên'}</p>
            <Button variant="secondary" onClick={() => setSelectedId('')}>Đóng danh sách</Button>
          </div>
        </div>}
      </Modal>
    </div>
  );
}
