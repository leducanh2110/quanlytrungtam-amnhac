import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { monthlyFeeService } from '../api/monthlyFee.js';
import { useAuth } from '../../auth/context.js';
import { Button, Card, Input, Select, Modal, Badge } from '../../../components/ui/index.jsx';
import PaymentDetails from '../../payments/components/PaymentDetails.jsx';
import useRemoteData from '../../../hooks/useRemoteData.js';
import usePolling from '../../../hooks/usePolling.js';
import usePaymentPolling from '../../payments/hooks/usePaymentPolling.js';

const money = value => `${Number(value || 0).toLocaleString('vi-VN')}đ`;
const date = value => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
export default function MonthlyFees() {
  const { refreshLearningAccess } = useAuth();
  const [params] = useSearchParams();
  const deepFee = params.get('fee');
  const [filters, setFilters] = useState({ period: '', status: '', page: 1 });
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState(null);
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deepRetry, setDeepRetry] = useState(0);
  const request = useRef(0);
  const fetchFees = useCallback(config => monthlyFeeService.mine(Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '')), config), [filters]);
  const result = useRemoteData(JSON.stringify([filters, revision]), fetchFees);
  const data = result.data || { fees: [], summary: {}, total: 0, totalPages: 0 };
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const openPayment = useCallback(async fee => {
    const key = ++request.current;
    setSelected(fee); setOrder(null); setBusy(true); setError(''); setNotice('');
    try { const { data } = await monthlyFeeService.checkout(fee._id); if (key === request.current) setOrder(data); }
    catch (err) { if (key === request.current) setError(err.response?.data?.message || 'Không thể tạo mã QR. Vui lòng thử lại.'); }
    finally { if (key === request.current) setBusy(false); }
  }, []);
  useEffect(() => {
    if (!deepFee || !/^[a-f0-9]{24}$/i.test(deepFee)) return;
    const controller = new AbortController();
    monthlyFeeService.one(deepFee, { signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) openPayment(data); })
      .catch(error => { if (!controller.signal.aborted) setError(error.response?.data?.message || 'Chưa thể mở thông báo học phí. Vui lòng thử lại.'); });
    return () => controller.abort();
  }, [deepFee, deepRetry, openPayment]);
  usePolling(refresh, { interval: 30000, immediate: false });
  const fetchPayment = useCallback(config => monthlyFeeService.payment(selected._id, config), [selected]);
  const updatePayment = useCallback(data => {
        setOrder(data);
        setError('');
        if (data.status === 'paid' && order?.status !== 'paid') {
          refresh(); refreshLearningAccess();
          window.dispatchEvent(new Event('monthly-fees:update'));
          setNotice('Học phí đã được xác nhận tự động. Kiểm tra các khoản quá hạn còn lại trước khi vào học.');
        }
  }, [order?.status, refresh, refreshLearningAccess]);
  const payment = usePaymentPolling(fetchPayment, { enabled: !!selected && !!order, requestKey: `${selected?._id}:${order?._id}`,
    onUpdate: updatePayment, watchDelivery: true });
  const change = (key, value) => setFilters(current => ({ ...current, [key]: value, page: 1 }));
  return <div className="space-y-6">
    <PageHeader title={<>Học phí hàng tháng</>} eyebrow={<>Học phí & quyền học</>} description={<>Đóng học phí qua QR cho lớp offline, offline 1 kèm 1 và các lớp online có giảng viên.</>} />
    <Card className="p-5 grid sm:grid-cols-3 gap-4 items-end"><Input label="Tháng học phí" aria-label="Tháng học phí của tôi" type="month" value={filters.period} onChange={e => change('period', e.target.value)} /><Select label="Trạng thái" aria-label="Trạng thái học phí của tôi" value={filters.status} onChange={e => change('status', e.target.value)} options={[{ value: '', label: 'Tất cả' }, { value: 'paid', label: 'Đã nộp' }, { value: 'pending', label: 'Chưa đến hạn' }, { value: 'overdue', label: 'Đã quá hạn' }]} /><Button variant="secondary" onClick={() => setFilters({ period: '', status: '', page: 1 })}>Xóa bộ lọc</Button></Card>
    {error && !selected && <div className="space-y-3"><p role="alert" className="text-red-700">{error}</p>{deepFee && <Button variant="secondary" onClick={() => { setError(''); setDeepRetry(value => value + 1); }}>Thử mở lại thông báo</Button>}</div>}
    {notice && <p role="status" className="p-4 bg-green-50 text-green-800 rounded-xl">{notice}</p>}
    {result.loading ? <p role="status" className="text-slate-500">Đang tải học phí...</p> : result.error ? <div role="alert" className="p-4 rounded-xl bg-red-50 text-red-700"><p>{result.error}</p><Button className="mt-3" variant="secondary" onClick={refresh}>Tải lại học phí</Button></div> : <>
      <div className="grid sm:grid-cols-3 gap-4">{[['Chưa nộp', money(data.summary.unpaidAmount)], ['Đã quá hạn', `${data.summary.overdueCount || 0} khoản`], ['Đã nộp', money(data.summary.paidAmount)]].map(([label, value]) => <Card key={label} className="p-5"><p className="text-sm text-slate-500">{label}</p><p className="font-bold text-2xl mt-2">{value}</p></Card>)}</div>
      {!!data.summary.overdueCount && <div role="alert" className="p-4 rounded-xl bg-red-50 text-red-800">Có học phí quá hạn trong danh sách đang lọc. Quyền học của lớp/đăng ký liên quan đang tạm dừng. Thanh toán đủ các khoản quá hạn để tự mở lại.</div>}
      {!data.fees.length && <Card className="p-8 text-center text-slate-500">Chưa có thông báo học phí phù hợp. Admin sẽ thông báo số tiền và hạn nộp tại đây.</Card>}
      <div className="space-y-4">{data.fees.map(fee => <Card key={fee._id} className={`p-5 space-y-3 ${fee._id === deepFee ? 'ring-2 ring-blue-300' : ''}`}>
        <div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-bold text-lg">{fee.title}</h2><p className="text-sm text-slate-500 mt-1">{fee.course?.title || fee.courseTitle} · {fee.class?.name || fee.className}</p></div><Badge variant={fee.effectiveStatus === 'paid' ? 'success' : fee.effectiveStatus === 'overdue' ? 'danger' : 'warning'}>{fee.effectiveStatus === 'paid' ? 'Đã nộp' : fee.effectiveStatus === 'overdue' ? 'Quá hạn' : 'Chưa đến hạn'}</Badge></div>
        <p className="text-2xl font-bold text-blue-700">{money(fee.amount)}</p><p className="text-sm text-slate-600">Tháng {fee.period} · Hạn nộp: {date(fee.dueDate)}</p>
        {fee.paidAt && <p className="text-sm text-green-700">Thanh toán lúc {date(fee.paidAt)}</p>}
        <div className="flex flex-wrap gap-3"><Button disabled={busy} variant={fee.status === 'paid' ? 'outline' : 'primary'} onClick={() => openPayment(fee)}>{fee.status === 'paid' ? 'Xem thanh toán' : 'Thanh toán học phí QR'}</Button><Link className="text-blue-600 self-center text-sm" to="/student/classes">Lớp học của tôi</Link></div>
      </Card>)}</div>
      <div className="flex flex-wrap justify-between items-center gap-3 text-sm text-slate-500"><p>{data.total} khoản · Trang {filters.page}/{Math.max(1, data.totalPages)}</p><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={filters.page <= 1} onClick={() => setFilters(current => ({ ...current, page: current.page - 1 }))}>Trước</Button><Button size="sm" variant="secondary" disabled={filters.page >= data.totalPages} onClick={() => setFilters(current => ({ ...current, page: current.page + 1 }))}>Sau</Button></div></div>
    </>}
    <Modal isOpen={!!selected} busy={busy} onClose={() => { request.current++; setSelected(null); setOrder(null); setBusy(false); setError(''); }} title={`Học phí ${selected?.period || ''}`}>
      {busy ? <p role="status">Đang tạo / tải mã QR...</p> : order ? <PaymentDetails order={order} onRefresh={payment.refresh} checking={payment.checking} statusError={payment.error} checkedAt={payment.checkedAt} /> : <Button onClick={() => openPayment(selected)}>Thử tạo lại mã QR</Button>}
      {order?.status === 'cancelled' && <Button className="mt-4" disabled={busy} onClick={() => openPayment(selected)}>Tạo thanh toán học phí mới</Button>}
      {error && <p role="alert" className="text-sm text-red-700 mt-3">{error}</p>}
    </Modal>
  </div>;
}
