import PageHeader from '../../../components/layout/PageHeader.jsx';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { orderService } from '../api/order.js';
import { Button, Card, Input, Select, Table, Badge } from '../../../components/ui/index.jsx';
import { useAuth } from '../../auth/context.js';
import CoursePurchases from '../../enrollments/components/CoursePurchases.jsx';
const money = value => `${Number(value).toLocaleString('vi-VN')}đ`;
const date = value => value ? new Date(value).toLocaleString('vi-VN') : '—';
export default function OrderHistory() {
  const { user, token, hasSelfPaced, hasLiveLearning, canPayTuition, refreshLearningAccess } = useAuth();
  const [filters, setFilters] = useState({ status: '', from: '', to: '', page: 1 });
  const [retry, setRetry] = useState(0);
  const refreshOrders = useCallback(() => {
    setRetry(value => value + 1);
    refreshLearningAccess();
  }, [refreshLearningAccess]);
  const invalidRange = filters.from && filters.to && filters.from > filters.to;
  const fetchOrders = useCallback(config => orderService.getMy(Object.fromEntries(Object.entries({ ...filters, limit: 20 }).filter(([, value]) => value !== '')), config), [filters]);
  const { data, loading, error } = useRemoteData(JSON.stringify([user?.id, token, filters, retry]), fetchOrders, !invalidRange);
  const result = data || { orders: [], total: 0, totalPages: 0 };
  const change = (key, value) => setFilters(current => ({ ...current, [key]: value, page: 1 }));
  return <div className="space-y-6">
    <PageHeader title={<>Lịch sử đơn hàng</>} description={<>Đơn khóa học và tab / bản nhạc mua bằng tài khoản của bạn.</>} />
    <CoursePurchases onPaymentChanged={refreshOrders} />
    <Card className="p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
      <Select label="Trạng thái" aria-label="Trạng thái đơn hàng" value={filters.status} onChange={e => change('status', e.target.value)} options={[{ value: '', label: 'Tất cả' }, { value: 'pending', label: 'Chờ thanh toán' }, { value: 'paid', label: 'Đã thanh toán' }, { value: 'cancelled', label: 'Đã hủy' }]} />
      <Input label="Từ ngày" aria-label="Từ ngày" type="date" value={filters.from} onChange={e => change('from', e.target.value)} />
      <Input label="Đến ngày" aria-label="Đến ngày" type="date" min={filters.from || undefined} value={filters.to} onChange={e => change('to', e.target.value)} />
      <Button variant="secondary" onClick={() => setFilters({ status: '', from: '', to: '', page: 1 })}>Xóa bộ lọc</Button>
    </Card>
    {invalidRange && <p role="alert" className="text-red-600">Ngày kết thúc phải sau ngày bắt đầu.</p>}
    {error && <div role="alert"><p className="text-red-600 mb-2">{error}</p><Button variant="secondary" onClick={() => setRetry(value => value + 1)}>Thử lại</Button></div>}
    {!invalidRange && !error && <>
      <Table loading={loading} data={result.orders} emptyMessage="Bạn chưa có đơn hàng nào" columns={[
        { key: 'reference', title: 'Mã đơn', render: value => <span className="font-mono break-all">{value}</span> },
        { key: 'items', title: 'Sản phẩm / khóa học', render: (items, row) => <div className="min-w-40 space-y-1">
          {items.map((item, index) => <p key={index}>{item.title}{row.status === 'paid' && item.courseId && hasSelfPaced && (row.kind === 'cart' || row.enrollmentType === 'online_self_paced') && <Link className="block text-blue-600 text-xs" to={`/student/lectures?course=${item.courseId}`}>Mở bài giảng →</Link>}</p>)}
          {row.tuitionId && canPayTuition && <Link className="text-blue-600 text-xs" to={`/student/tuition?fee=${row.tuitionId}`}>Xem học phí →</Link>}
          {row.enrollmentId && !row.tuitionId && hasLiveLearning && row.enrollmentType !== 'online_self_paced' && row.kind !== 'cart' && <Link className="text-blue-600 text-xs" to="/student/classes">Lớp học của tôi →</Link>}
        </div> },
        { key: 'kind', title: 'Loại', render: (value, row) => value === 'digital' ? 'Tab & bản nhạc' : value === 'cart' ? row.items.some(item => item.productId) ? 'Khóa học & tab' : 'Giỏ khóa học' : value === 'tuition' ? 'Học phí tháng' : 'Khóa học' },
        { key: 'amount', title: 'Số tiền', render: (value, row) => <div className="whitespace-nowrap"><strong>{money(value)}</strong>{row.discountAmount > 0 && <><p className="text-xs text-gray-400"><del>{money(row.originalAmount)}</del></p><p className="text-xs text-green-700">Giảm {money(row.discountAmount)} · {row.couponCode}</p></>}</div> },
        { key: 'status', title: 'Trạng thái', render: value => <Badge variant={value === 'paid' ? 'success' : 'warning'}>{value === 'paid' ? 'Đã thanh toán' : value === 'cancelled' ? 'Đã hủy · quá 30 phút' : 'Chờ thanh toán'}</Badge> },
        { key: 'createdAt', title: 'Ngày tạo', render: date }, { key: 'paidAt', title: 'Ngày thanh toán', render: date },
        { key: '_id', title: 'Thao tác', render: (id, row) => row.kind === 'digital'
          ? <Link className="text-primary underline text-sm" to={`/tabs/orders/${id}`}>{row.status === 'paid' ? 'Xem đơn & tài liệu' : row.status === 'cancelled' ? 'Xem đơn đã hủy' : 'Tiếp tục thanh toán'}</Link> : null },
      ]} />
      <div className="flex flex-wrap items-center justify-between gap-4 text-sm"><p>{result.total} đơn hàng · Trang {filters.page}/{Math.max(1, result.totalPages)}</p><div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={loading || filters.page <= 1} onClick={() => setFilters(current => ({ ...current, page: current.page - 1 }))}>Trước</Button>
        <Button variant="secondary" size="sm" disabled={loading || filters.page >= result.totalPages} onClick={() => setFilters(current => ({ ...current, page: current.page + 1 }))}>Sau</Button>
      </div></div>
    </>}
  </div>;
}
