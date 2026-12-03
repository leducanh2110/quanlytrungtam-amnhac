import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useState } from 'react';
import { onlineService } from '../api/online.js';
import usePolling from '../../../hooks/usePolling.js';
import { Card, Table } from '../../../components/ui/index.jsx';

export default function Registrations() {
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const fetchRegistrations = useCallback(async config => {
    try {
      const payments = await onlineService.adminOrders(config);
      if (config.signal.aborted) return;
      setOrders(payments.data); setError('');
    } catch (err) { if (!config.signal.aborted) setError(err.response?.data?.message || 'Không thể tải đăng ký.'); }
    finally { if (!config.signal.aborted) setLoading(false); }
  }, []);
  usePolling(fetchRegistrations, { interval: 10000 });
  const columns = [
    { key: 'student', title: 'Học viên', render: v => <span>{v?.name}<br /><span className="text-xs text-gray-500">{v?.email}</span></span> },
    { key: 'course', title: 'Khóa học / sản phẩm', render: (v, row) => <span>{v?.title || row.lineItems?.map(item => item.title).join(', ')}<br /><span className="text-xs text-gray-500">{row.kind === 'cart' ? row.lineItems?.some(item => item.product) ? 'Khóa học & tab' : 'Giỏ khóa học' : 'Video & tài liệu'}</span></span> },
    { key: 'amount', title: 'Số tiền', render: v => `${v.toLocaleString('vi-VN')}đ` },
    { key: 'reference', title: 'Nội dung chuyển khoản' },
    { key: 'status', title: 'Thanh toán', render: v => v === 'paid' ? 'Đã xác nhận tự động' : v === 'cancelled' ? 'Đã hủy' : 'Chờ chuyển khoản' },
    { key: 'emailSentAt', title: 'Email mã tham gia', render: (v, row) => v ? 'Đã gửi' : row.status === 'paid' ? `Đang chờ gửi (${row.emailAttempts} lần thử)` : '—' },
  ];
  return <div className="space-y-6"><PageHeader title={<>Đăng ký & thanh toán</>} description="Đơn mua khóa tự học qua SePay." />
    {error && <p role="alert" className="text-red-600">{error}</p>}
    <Card className="p-4"><h2 className="font-semibold mb-4">Giao dịch QR online (500 giao dịch gần nhất)</h2><Table columns={columns} data={orders} loading={loading} /></Card>
  </div>;
}
