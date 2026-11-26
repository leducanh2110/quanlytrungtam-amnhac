import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { enrollmentService } from '../api/enrollment.js';
import { onlineService } from '../api/online.js';
import usePolling from '../../../hooks/usePolling.js';
import { Button, Card, Table } from '../../../components/ui/index.jsx';

const labels = { online_self_paced: 'Video & tài liệu', online_1v1: 'Online 1–1', online_group: 'Lớp online' };
export default function Registrations() {
  const [orders, setOrders] = useState([]);
  const [offline, setOffline] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const fetchRegistrations = useCallback(async config => {
    try {
      const [payments, enrollments] = await Promise.all([onlineService.adminOrders(config), enrollmentService.getAll(config)]);
      if (config.signal.aborted) return;
      setOrders(payments.data); setOffline(enrollments.data.filter(e => e.enrollmentType.startsWith('offline')));
    } catch (err) { if (!config.signal.aborted) setError(err.response?.data?.message || 'Không thể tải đăng ký.'); }
    finally { if (!config.signal.aborted) setLoading(false); }
  }, []);
  const load = usePolling(fetchRegistrations, { interval: 10000 });
  const review = async (id, approve) => {
    const reason = approve ? '' : window.prompt('Lý do từ chối đăng ký offline:');
    if (!approve && !reason?.trim()) return;
    setBusy(id); setError('');
    try { if (approve) await enrollmentService.approve(id); else await enrollmentService.reject(id, { reason }); await load(); }
    catch (err) { setError(err.response?.data?.message || 'Không thể cập nhật.'); }
    finally { setBusy(''); }
  };
  const columns = [
    { key: 'student', title: 'Học viên', render: v => <span>{v?.name}<br /><span className="text-xs text-gray-500">{v?.email}</span></span> },
    { key: 'course', title: 'Khóa học / sản phẩm', render: (v, row) => <span>{v?.title || row.lineItems?.map(item => item.title).join(', ')}<br /><span className="text-xs text-gray-500">{row.kind === 'cart' ? row.lineItems?.some(item => item.product) ? 'Khóa học & tab' : 'Giỏ khóa học' : labels[row.enrollmentType]}</span></span> },
    { key: 'amount', title: 'Số tiền', render: v => `${v.toLocaleString('vi-VN')}đ` },
    { key: 'reference', title: 'Nội dung chuyển khoản' },
    { key: 'status', title: 'Thanh toán', render: v => v === 'paid' ? 'Đã xác nhận tự động' : 'Chờ chuyển khoản' },
    { key: 'emailSentAt', title: 'Email mã tham gia', render: (v, row) => v ? 'Đã gửi' : row.status === 'paid' ? `Đang chờ gửi (${row.emailAttempts} lần thử)` : '—' },
  ];
  return <div className="space-y-6"><PageHeader title={<>Đăng ký & thanh toán</>} description={<>Thanh toán online tự xác nhận qua SePay. <Link className="text-blue-600" to="/consultations?view=classes">Tư vấn và xếp lớp online →</Link></>} />
    {error && <p role="alert" className="text-red-600">{error}</p>}
    <Card className="p-4"><h2 className="font-semibold mb-4">Giao dịch QR online (500 giao dịch gần nhất)</h2><Table columns={columns} data={orders} loading={loading} /></Card>
    <Card className="p-4"><h2 className="font-semibold mb-4">Đăng ký offline</h2><Table loading={loading} data={offline} columns={[
      { key: 'student', title: 'Học viên', render: v => v?.name }, { key: 'course', title: 'Khóa học', render: v => v?.title },
      { key: 'status', title: 'Trạng thái', render: v => ({ pending: 'Chờ duyệt', confirmed: 'Đã duyệt', cancelled: 'Đã từ chối' })[v] },
      { key: '_id', title: 'Xử lý', render: (id, row) => row.status === 'pending' ? <div className="flex gap-2"><Button size="sm" loading={busy === id} onClick={() => review(id, true)}>Duyệt</Button><Button size="sm" variant="outline" disabled={busy === id} onClick={() => review(id, false)}>Từ chối</Button></div> : '—' },
    ]} /></Card>
  </div>;
}
