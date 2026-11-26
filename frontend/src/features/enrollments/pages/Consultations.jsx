import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/context.js';
import { useSearchParams, Link } from 'react-router-dom';
import { onlineService } from '../api/online.js';
import { classService } from '../../classes/api/class.js';
import { Button, Card, Input, Select } from '../../../components/ui/index.jsx';
import usePolling from '../../../hooks/usePolling.js';

export default function Consultations() {
  const { isAdmin } = useAuth();
  const [params] = useSearchParams();
  const enrollmentId = params.get('enrollment');
  const [threads, setThreads] = useState([]);
  const [selected, setSelected] = useState('');
  const [thread, setThread] = useState(null);
  const [text, setText] = useState('');
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loadError, setLoadError] = useState('');
  const selection = useRef('');
  const requestedEnrollment = useRef(null);
  useEffect(() => { selection.current = selected; }, [selected]);
  const fetchThreads = useCallback(async (config = {}) => {
    try {
      const { data } = await onlineService.conversations(config);
      if (config.signal?.aborted) return;
      setThreads(data);
      if (enrollmentId && requestedEnrollment.current !== enrollmentId) {
        const target = data.find(item => (item.enrollment?._id || item.enrollment) === enrollmentId);
        if (target) { requestedEnrollment.current = enrollmentId; setSelected(target._id); }
      }
      if (selected) { const response = await onlineService.conversation(selected, config); if (!config.signal?.aborted && selection.current === selected) setThread(response.data); }
      setLoadError('');
    } catch (err) { if (!config.signal?.aborted) setLoadError(err.response?.data?.message || 'Không thể tải hội thoại.'); }
    finally { if (!config.signal?.aborted) setLoading(false); }
  }, [selected, enrollmentId]);
  const load = usePolling(fetchThreads, { requestKey: `${selected}:${enrollmentId}` });
  useEffect(() => {
    if (!isAdmin) return;
    classService.getAll().then(res => setClasses(res.data.classes || []))
      .catch(() => setError('Không thể tải danh sách lớp.'));
  }, [isAdmin]);
  const run = async action => {
    setBusy(true); setError(''); setNotice('');
    try { await action(); await load(); }
    catch (err) { setError(err.response?.data?.message || 'Không thể thực hiện.'); }
    finally { setBusy(false); }
  };
  const eligible = classes.filter(c => c.mode === 'online' && c.status !== 'finished'
    && c.teacher && ((c.students?.length || 0) < c.maxStudents || c._id === (thread?.enrollment?.classId?._id || thread?.enrollment?.classId))
    && c.course?._id === thread?.course?._id
    && (thread?.enrollment?.enrollmentType !== 'online_1v1' || c.maxStudents === 1));
  const filtered = threads.filter(t => (!status || t.status === status)
    && [t.student?.name, t.student?.email, t.course?.title].some(value => value?.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))));
  return <div className="space-y-5">
    <PageHeader title={<>Tư vấn & xếp lớp online</>} eyebrow={<>Trao đổi & đồng hành</>} />
    <p className="text-gray-500">Trao đổi về mục tiêu, trình độ và lịch rảnh. Admin sẽ xếp lớp phù hợp ngay trong hội thoại.</p>
    {loadError && <div role="alert" className="p-4 rounded-xl bg-red-50 text-red-700"><p>{loadError}</p><Button className="mt-2" variant="secondary" onClick={load}>Tải lại hội thoại</Button></div>}
    {error && <p role="alert" className="text-red-600">{error}</p>}{notice && <p role="status" className="text-green-700">{notice}</p>}
    <div className="grid lg:grid-cols-3 gap-5">
      <Card className="p-3 space-y-3 min-w-0">
        <Input label="Tìm yêu cầu tư vấn" aria-label="Tìm yêu cầu tư vấn" type="search" placeholder="Tên, email hoặc khóa học" value={search} onChange={e => setSearch(e.target.value)} />
        <Select label="Trạng thái tư vấn" aria-label="Trạng thái tư vấn" value={status} onChange={e => setStatus(e.target.value)} options={[{ value: '', label: 'Tất cả trạng thái' }, { value: 'new', label: 'Yêu cầu mới' }, { value: 'advising', label: 'Đang tư vấn' }, { value: 'assigned', label: 'Đã xếp lớp' }]} />
        {loading ? <p>Đang tải...</p> : filtered.length ? filtered.map(t => <button key={t._id} aria-label={`Mở tư vấn ${t.student?.name || 'Học viên'} - ${t.course?.title || 'Khóa học'}`} disabled={busy} onClick={() => { setSelected(t._id); setThread(null); setClassId(''); setText(''); setNotice(''); setError(''); }} className={`block w-full rounded-lg p-3 text-left ${selected === t._id ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50'}`}>
        <span className="block font-semibold">{t.course?.title || 'Khóa học đã xóa'}</span><span className="text-sm">{isAdmin ? t.student?.name : 'Admin trung tâm'} · {t.status === 'assigned' ? 'Đã xếp lớp' : t.status === 'advising' ? 'Đang tư vấn' : 'Yêu cầu mới'}</span>
      </button>) : <p className="p-4 text-gray-500">{search || status ? 'Không tìm thấy yêu cầu phù hợp.' : isAdmin ? 'Chưa có yêu cầu tư vấn khóa học.' : 'Chưa có hội thoại. Chọn “Nhắn tin tư vấn” trên trang khóa học để bắt đầu.'}</p>}</Card>
      <Card className="lg:col-span-2 p-5 space-y-4 min-w-0">{!thread || thread._id !== selected ? <p className="text-gray-500">{selected ? 'Đang tải hội thoại...' : 'Chọn hội thoại để xem và trả lời.'}</p> : <>
        <h2 className="font-semibold">{thread.course?.title} {isAdmin && `· ${thread.student?.name}`}</h2>
        <div className="max-h-[420px] overflow-y-auto space-y-3" aria-live="polite">{thread.messages.map(m => <div key={m._id} className={`rounded-xl p-3 ${m.role === 'admin' ? 'bg-blue-50' : 'bg-gray-100'}`}><p className="font-medium text-sm">{m.role === 'admin' ? 'Admin' : thread.student?.name || 'Học viên'}</p><p className="whitespace-pre-wrap break-words">{m.text}</p><time className="text-xs text-gray-500">{new Date(m.sentAt).toLocaleString('vi-VN')}</time></div>)}</div>
        <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); run(async () => { await onlineService.message(selected, text); setText(''); }); }}>
          <Input label="Tin nhắn" containerClassName="flex-1 min-w-0" required maxLength={2000} value={text} onChange={e => setText(e.target.value)} placeholder="Nhập tin nhắn..." /><Button type="submit" loading={busy}>Gửi</Button>
        </form>
        {thread.enrollment?.classId && <div className="bg-green-50 rounded-xl p-4 text-green-800 text-sm"><p>Đã xếp lớp. Học phí được thông báo và thanh toán theo tháng.</p><Link className="inline-block font-semibold mt-2 text-blue-700" to={isAdmin ? '/admin/tuition' : '/student/tuition'}>{isAdmin ? 'Tạo & quản lý thông báo học phí' : 'Xem thông báo & thanh toán học phí'}</Link></div>}
        {isAdmin && !thread.enrollment?.classId && thread.enrollment?.status !== 'cancelled' && <form className="border-t pt-4 space-y-3" onSubmit={e => { e.preventDefault(); run(async () => { const { data } = await onlineService.assign(selected, classId); setNotice(data.message); await classService.getAll().then(response => setClasses(response.data.classes || [])).catch(() => setClasses([])); }); }}>
          <label className="block text-sm font-medium">Xếp lớp online<select aria-label="Xếp lớp online" className="block w-full p-3 border rounded-lg mt-2" required disabled={busy || !eligible.length} value={classId} onChange={e => setClassId(e.target.value)}><option value="">Chọn lớp cùng khóa học</option>{eligible.map(c => <option key={c._id} value={c._id}>{c.name} · {c.students.length}/{c.maxStudents} · {c.teacher?.name}</option>)}</select></label>
          {!eligible.length && <p className="text-sm text-amber-700">Chưa có lớp online còn chỗ, có giảng viên và phù hợp khóa học này.</p>}
          <p className="text-sm text-gray-500"><Link to="/admin/classes" className="text-blue-600 underline">Tạo lớp online hoặc kiểm tra sĩ số</Link> trước khi xếp lớp. Lớp 1 kèm 1 đặt sĩ số tối đa là 1.</p><Button type="submit" loading={busy} disabled={!classId || !eligible.length}>Xác nhận xếp lớp</Button>
        </form>}
      </>}</Card>
    </div>
  </div>;
}
