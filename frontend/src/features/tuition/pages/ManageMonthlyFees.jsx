import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Input, Select, Modal, Table, Badge } from '../../../components/ui/index.jsx';
import { classService } from '../../classes/api/class.js';
import { enrollmentService } from '../../enrollments/api/enrollment.js';
import { monthlyFeeService } from '../api/monthlyFee.js';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { Plus, RefreshCw, Search } from 'lucide-react';

const money = value => `${Number(value || 0).toLocaleString('vi-VN')}đ`;
const day = value => value ? new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '—';
const periodNow = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);
const types = { offline_class: 'Offline theo lớp', offline_1v1: 'Offline 1 kèm 1', online_1v1: 'Online 1 kèm 1', online_group: 'Online theo lớp' };
const statuses = [{ value: '', label: 'Tất cả trạng thái' }, { value: 'paid', label: 'Đã nộp' }, { value: 'pending', label: 'Chưa đến hạn' }, { value: 'overdue', label: 'Quá hạn' }];
const label = { paid: 'Đã nộp', pending: 'Chưa đến hạn', overdue: 'Quá hạn · Tạm khóa quyền học' };
export default function ManageMonthlyFees() {
  const [classes, setClasses] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [targetError, setTargetError] = useState('');
  const [targetsLoading, setTargetsLoading] = useState(true);
  const [filters, setFilters] = useState({ period: periodNow(), classId: '', status: '', search: '', page: 1 });
  const [search, setSearch] = useState('');
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ mode: 'class', classId: '', enrollmentId: '', period: periodNow(), amount: '', dueDate: '', title: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fetchFees = useCallback(config => monthlyFeeService.list(Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '')), config), [filters]);
  const result = useRemoteData(JSON.stringify([filters, revision]), fetchFees);
  const data = result.data || { fees: [], summary: {}, byClass: [], total: 0, totalPages: 0 };
  const loadTargets = useCallback(async () => {
    setTargetsLoading(true); setTargetError('');
    try {
      const [cls, enrolled] = await Promise.all([classService.getAll(), enrollmentService.getAll()]);
      setClasses(cls.data.classes || []);
      setEnrollments(enrolled.data.filter(item => types[item.enrollmentType] && item.status !== 'cancelled'
        && (!item.enrollmentType.startsWith('offline') || item.status === 'confirmed')));
    } catch { setTargetError('Không thể tải lớp/đăng ký học.'); }
    finally { setTargetsLoading(false); }
  }, []);
  useEffect(() => { loadTargets(); }, [loadTargets]);
  useEffect(() => {
    const timer = setTimeout(() => setFilters(current => ({ ...current, search: search.trim(), page: 1 })), 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    const update = () => setRevision(value => value + 1);
    window.addEventListener('focus', update); return () => window.removeEventListener('focus', update);
  }, []);
  const change = (key, value) => setFilters(current => ({ ...current, [key]: value, page: 1 }));
  const field = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const create = async event => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const { data } = await monthlyFeeService.create({ title: form.title.trim() || `Học phí tháng ${form.period}`, period: form.period,
        amount: Number(form.amount), dueDate: form.dueDate,
        ...(form.mode === 'class' ? { classId: form.classId } : { enrollmentId: form.enrollmentId }) });
      setNotice(data.message + (data.conflicts?.length ? ` Cần kiểm tra: ${data.conflicts.join(', ')}.` : ''));
      const selectedEnrollment = enrollments.find(item => item._id === form.enrollmentId);
      setOpen(false); setSearch(''); setFilters({ period: form.period, page: 1, status: '', search: '',
        classId: form.mode === 'class' ? form.classId : selectedEnrollment?.classId?._id || selectedEnrollment?.classId || '' });
      setRevision(value => value + 1); loadTargets();
    } catch (err) { setError(err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Không thể tạo học phí.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <PageHeader title={<>Quản lý học phí tháng</>} description={<>Tạo thông báo, đặt hạn nộp và theo dõi thanh toán QR tự động.</>} actions={<><Button icon={Plus} onClick={() => { setOpen(true); setError(''); setNotice(''); }}>Tạo thông báo học phí</Button></>} />
    {notice && <p role="status" className="p-4 rounded-xl bg-green-50 text-green-800">{notice}</p>}
    <Card className="p-4 sm:p-5 grid sm:grid-cols-2 xl:grid-cols-4 gap-4 items-end">
      <Input label="Tháng học phí" aria-label="Tháng học phí" type="month" value={filters.period} onChange={e => change('period', e.target.value)} />
      <Select label="Lọc theo lớp" aria-label="Lọc học phí theo lớp" value={filters.classId} onChange={e => change('classId', e.target.value)} options={[{ value: '', label: 'Tất cả lớp / 1 kèm 1' }, ...classes.map(cls => ({ value: cls._id, label: cls.name }))]} />
      <Select label="Trạng thái" aria-label="Trạng thái học phí" value={filters.status} onChange={e => change('status', e.target.value)} options={statuses} />
      <Input label="Tìm học viên / khóa học" aria-label="Tìm học phí" icon={Search} type="search" maxLength={100} value={search} onChange={e => setSearch(e.target.value)} />
      <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-4"><Button variant="secondary" onClick={() => { setSearch(''); setFilters({ period: '', classId: '', status: '', search: '', page: 1 }); }}>Xóa bộ lọc</Button><Button variant="secondary" icon={RefreshCw} disabled={result.loading} onClick={() => setRevision(value => value + 1)}>Cập nhật học phí</Button></div>
    </Card>
    {result.error ? <div role="alert" className="p-4 bg-red-50 text-red-700 rounded-xl"><p>{result.error}</p><Button className="mt-3" variant="secondary" onClick={() => setRevision(value => value + 1)}>Thử lại</Button></div> : <>
      {!result.loading && <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">{[
        ['Đã nộp', `${data.summary.paidCount || 0} khoản`, money(data.summary.paidAmount)],
        ['Chưa nộp', `${data.summary.unpaidCount || 0} khoản`, money(data.summary.unpaidAmount)],
        ['Đã quá hạn', `${data.summary.overdueCount || 0} khoản`, 'Tạm khóa quyền học liên quan'],
        ['Tổng phải thu', `${data.summary.count || 0} khoản`, money(data.summary.amount)],
      ].map(([title, number, caption]) => <Card key={title} className="p-5"><p className="text-sm text-slate-500">{title}</p><p className="text-2xl font-bold mt-2">{number}</p><p className="text-sm text-slate-600 mt-2">{caption}</p></Card>)}</div>}
      <section aria-label="Thống kê học phí theo lớp" className="space-y-3"><h2 className="font-bold text-lg">Thống kê theo lớp / đợt thu</h2><p className="text-sm text-slate-500">Tổng hợp mọi trạng thái trong tháng, lớp và từ khóa đang chọn.</p><Table loading={result.loading} data={data.byClass} columns={[
        { key: 'className', title: 'Lớp / 1 kèm 1' }, { key: 'courseTitle', title: 'Khóa học' },
        { key: 'count', title: 'Phải nộp' }, { key: 'paidCount', title: 'Đã nộp' }, { key: 'unpaidCount', title: 'Chưa nộp' },
        { key: 'overdueCount', title: 'Quá hạn' }, { key: 'paidAmount', title: 'Đã thu', render: money }, { key: 'unpaidAmount', title: 'Chưa thu', render: money },
      ]} /></section>
      <section aria-label="Danh sách học phí" className="space-y-3"><h2 className="font-bold text-lg">Chi tiết học viên</h2><Table loading={result.loading} data={data.fees} emptyMessage="Không có học phí phù hợp." columns={[
        { key: 'studentName', title: 'Học viên', render: (_, row) => <div><p className="font-medium">{row.student?.name || row.studentName}</p><p className="text-xs text-slate-500">{row.student?.email || row.studentEmail}</p></div> },
        { key: 'title', title: 'Thông báo', render: (_, row) => <div className="min-w-44"><p>{row.title}</p><p className="text-xs text-slate-500">{row.class?.name || row.className} · {row.course?.title || row.courseTitle}</p></div> },
        { key: 'period', title: 'Tháng' }, { key: 'amount', title: 'Học phí', render: money },
        { key: 'dueDate', title: 'Hạn nộp', render: day },
        { key: 'effectiveStatus', title: 'Trạng thái', render: value => <Badge variant={value === 'paid' ? 'success' : value === 'overdue' ? 'danger' : 'warning'}>{label[value]}</Badge> },
        { key: 'paidAt', title: 'Đã thanh toán lúc', render: day },
        { key: 'noticeSentAt', title: 'Thông báo', render: value => value ? 'Đã gửi email' : 'Có trong tài khoản · Email chờ gửi' },
      ]} /></section>
      <div className="flex flex-wrap justify-between items-center gap-3 text-sm text-slate-500"><p>{data.total} khoản · Trang {filters.page}/{Math.max(1, data.totalPages)}</p><div className="flex gap-2"><Button variant="secondary" size="sm" disabled={result.loading || filters.page <= 1} onClick={() => setFilters(current => ({ ...current, page: current.page - 1 }))}>Trước</Button><Button variant="secondary" size="sm" disabled={result.loading || filters.page >= data.totalPages} onClick={() => setFilters(current => ({ ...current, page: current.page + 1 }))}>Sau</Button></div></div>
    </>}
    <Modal isOpen={open} onClose={() => !busy && setOpen(false)} title="Tạo thông báo nộp học phí">
      <form className="space-y-4" onSubmit={create}>
        {targetError && <div role="alert" className="text-red-600"><p>{targetError}</p><Button variant="secondary" size="sm" onClick={loadTargets}>Tải lại lớp / đăng ký</Button></div>}
        <Select label="Đối tượng thu" aria-label="Đối tượng thu" value={form.mode} onChange={e => field('mode', e.target.value)} options={[{ value: 'class', label: 'Cả lớp học' }, { value: 'enrollment', label: 'Một đăng ký / học 1 kèm 1' }]} />
        {form.mode === 'class' ? <Select label="Lớp học" aria-label="Lớp tạo học phí" required disabled={targetsLoading} value={form.classId} onChange={e => field('classId', e.target.value)} options={[{ value: '', label: 'Chọn lớp học' }, ...classes.map(cls => ({ value: cls._id, label: `${cls.name} · ${cls.students?.length || 0} học viên` }))]} />
          : <Select label="Đăng ký học" aria-label="Đăng ký tạo học phí" required disabled={targetsLoading} value={form.enrollmentId} onChange={e => field('enrollmentId', e.target.value)} options={[{ value: '', label: 'Chọn học viên / đăng ký' }, ...enrollments.map(item => ({ value: item._id, label: `${item.student?.name || 'Học viên'} · ${item.course?.title || ''} · ${types[item.enrollmentType]}` }))]} />}
        <Input label="Tháng học phí" aria-label="Tháng tạo học phí" type="month" required value={form.period} onChange={e => field('period', e.target.value)} />
        <Input label="Tên thông báo (không bắt buộc)" maxLength={200} value={form.title} onChange={e => field('title', e.target.value)} placeholder={`Học phí tháng ${form.period}`} />
        <Input label="Học phí mỗi học viên (VNĐ)" aria-label="Số tiền học phí" type="number" required min={1} max={Number.MAX_SAFE_INTEGER} step={1} value={form.amount} onChange={e => field('amount', e.target.value)} />
        <Input label="Hạn nộp (hết ngày, giờ Việt Nam)" aria-label="Hạn nộp học phí" type="date" required value={form.dueDate} onChange={e => field('dueDate', e.target.value)} />
        {form.dueDate && form.dueDate < new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) && <p role="status" className="text-sm text-amber-800">Hạn nộp đã qua. Các khoản chưa thanh toán sẽ tạm khóa quyền học ngay sau khi tạo thông báo.</p>}
        <p className="text-sm text-slate-500">Thông báo xuất hiện trong tài khoản và được gửi qua email. Quá hạn chưa nộp sẽ tạm khóa quyền học liên quan. Không tạo trùng cùng học viên/lớp và tháng; thông báo đã có được giữ nguyên.</p>
        {error && <p role="alert" className="text-red-600 text-sm">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3"><Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Hủy</Button><Button type="submit" loading={busy} disabled={targetsLoading || !!targetError}>Tạo thông báo</Button></div>
      </form>
    </Modal>
  </div>;
}
