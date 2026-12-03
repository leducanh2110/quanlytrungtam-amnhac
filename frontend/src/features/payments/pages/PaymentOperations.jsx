import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../../lib/http.js';
import PageHeader from '../../../components/layout/PageHeader.jsx';
import { Button, Card, Input, Select, Table, Badge, Modal } from '../../../components/ui/index.jsx';

const reasons = {
  PAID: 'Đúng đơn và số tiền', PAID_LATE: 'Tiền đến sau hạn QR', OUTGOING: 'Giao dịch tiền ra',
  REFERENCE_MISSING: 'Thiếu mã đơn', AMBIGUOUS_REFERENCE: 'Có nhiều mã đơn', ORDER_NOT_FOUND: 'Chưa tìm thấy đơn',
  CHECKOUT_NOT_READY: 'Đơn chưa sẵn sàng', ACCOUNT_MISMATCH: 'Sai tài khoản nhận', AMOUNT_MISMATCH: 'Sai số tiền',
  ORDER_CANCELLED: 'Tiền vào đơn đã hủy · cần đối soát với khách',
  ALREADY_PAID: 'Chuyển thêm vào đơn đã thanh toán', TRANSACTION_REUSED: 'Giao dịch đã gắn với đơn khác',
  TRANSACTION_CHANGED: 'Cùng ID nhưng dữ liệu thay đổi', PROCESSING_RETRY: 'Đang chờ xử lý lại',
  RETIRED_ORDER: 'Đơn thuộc dịch vụ đã ngừng. Kiểm tra khoản thu thủ công.',
};
const labels = { received: 'Đã nhận', matched: 'Đã khớp', review: 'Cần kiểm tra', ignored: 'Bỏ qua', failed: 'Chờ thử lại' };
const date = value => value ? new Date(value).toLocaleString('vi-VN') : 'Chưa có';
export default function PaymentOperations() {
  const [params] = useSearchParams();
  const initialReference = /^GC[A-F0-9]{20}$/.test(params.get('reference') || '') ? params.get('reference') : '';
  const [filters, setFilters] = useState({ state: '', reference: initialReference, page: 1 });
  const [reference, setReference] = useState(initialReference);
  const [data, setData] = useState({ items: [], emailReview: [], paidDuplicates: [], pages: 1, total: 0 });
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [resend, setResend] = useState(null);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData((await api.get('/payment-operations', { params: Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '')) })).data); }
    catch (err) { setError(err.response?.data?.message || 'Không thể tải nhật ký.'); }
    finally { setLoading(false); }
  }, [filters]);
  useEffect(() => { load(); }, [load]);
  const action = async (url, message) => {
    setBusy(true); setNotice(''); setError('');
    try { await api.post(url); await load(); setNotice(message); setResend(null); }
    catch (err) { setError(err.response?.data?.message || 'Không thể thực hiện.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <PageHeader title="Đối soát thanh toán" description="Nhật ký chuyển khoản và những đơn cần kiểm tra sau thanh toán." actions={<Button disabled={busy || loading} variant="outline" onClick={load}>Tải lại</Button>} />
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {notice && <p role="status" className="text-primary">{notice}</p>}
    <Card className="p-5 space-y-3">
      <p>Đối soát bù qua SePay API: {data.reconciliation?.enabled ? 'Đã bật' : 'Chưa bật'}. Lần hoàn tất gần nhất: {date(data.reconciliation?.lastSuccessAt)}.</p>
      {data.reconciliation?.errorCode && <p className="text-red-700">{data.reconciliation.errorCode}</p>}
      <p className="text-sm text-muted">Đối chiếu lại sử dụng mã đơn, tài khoản và số tiền gốc. Khoản sai hoặc chuyển dư cần admin kiểm tra với ngân hàng.</p>
      <Button variant="outline" disabled={busy || !data.reconciliation?.enabled} onClick={() => action('/payment-operations/sync', 'Đã chạy đối soát hoặc đang chờ lượt kế tiếp (tối đa mỗi 5 phút).')}>Đối soát SePay</Button>
    </Card>
    <form onSubmit={event => { event.preventDefault(); setFilters(current => ({ ...current, reference, page: 1 })); }} className="grid md:grid-cols-4 gap-4 items-end">
      <Select label="Trạng thái giao dịch" value={filters.state} onChange={event => setFilters(current => ({ ...current, state: event.target.value, page: 1 }))} options={[{ value: '', label: 'Tất cả' }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))]} />
      <Input label="Mã đơn đầy đủ" value={reference} maxLength={22} pattern="GC[A-F0-9]{20}" placeholder="GC..." onChange={event => setReference(event.target.value.trim().toUpperCase())} />
      <Button type="submit" variant="outline" disabled={loading}>Tìm kiếm</Button>
      <Button type="button" variant="outline" onClick={() => { setReference(''); setFilters({ state: '', reference: '', page: 1 }); }}>Xóa bộ lọc</Button>
    </form>
    <Table loading={loading} data={data.items} emptyMessage="Chưa có giao dịch phù hợp" columns={[
      { key: '_id', title: 'Giao dịch SePay' },
      { key: 'references', title: 'Mã đơn', render: values => values.join(', ') || 'Không có' },
      { key: 'amount', title: 'Số tiền', render: value => `${value.toLocaleString('vi-VN')}đ` },
      { key: 'state', title: 'Trạng thái', render: value => <Badge variant={value === 'matched' ? 'success' : 'warning'}>{labels[value]}</Badge> },
      { key: 'reason', title: 'Kết quả', render: (value, row) => ({ refund_pending: 'Chờ hoàn tiền', refunded: 'Đã hoàn tiền' })[row.resolution?.status] || reasons[value] || value },
      { key: 'createdAt', title: 'Đã nhận', render: date },
      { key: 'action', title: 'Thao tác', render: (_, row) => row.state !== 'matched' && row.state !== 'ignored' && <Button size="sm" variant="outline" disabled={busy || !!row.conflictAt} onClick={() => action(`/payment-operations/${row._id}/retry`, 'Đã đối chiếu lại giao dịch.')}>Đối chiếu lại</Button> },
    ]} />
    <div className="flex items-center justify-between gap-3"><p>{data.total} giao dịch · Trang {filters.page}/{data.pages}</p><div className="flex gap-2">
      <Button variant="outline" disabled={loading || filters.page <= 1} onClick={() => setFilters(current => ({ ...current, page: current.page - 1 }))}>Trước</Button>
      <Button variant="outline" disabled={loading || filters.page >= data.pages} onClick={() => setFilters(current => ({ ...current, page: current.page + 1 }))}>Sau</Button>
    </div></div>
    <Card className="p-5 space-y-4"><h2 className="text-xl font-semibold">Email và tài liệu cần kiểm tra</h2>
      <p className="text-sm text-muted">Kiểm tra trạng thái trên Brevo trước khi gửi lại email chưa xác định kết quả. Với tài liệu lỗi, khôi phục file trước; liên kết trong email cũ vẫn giữ nguyên.</p>
      {data.emailReview.length === 0 && <p>Không có cảnh báo giao hàng.</p>}
      {data.emailReview.map(order => <div key={order._id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3"><div><p className="font-mono">{order.reference}</p><p className="text-sm">{order.emailDeliveryState === 'uncertain' ? 'Cần xác minh email đã gửi hay chưa' : order.emailWarnings?.length ? `${order.emailWarnings.length} file đính kèm chưa sẵn sàng` : `Email chưa gửi được sau ${order.emailAttempts} lần xử lý`}</p></div><Button variant="outline" disabled={busy} onClick={() => setResend(order)}>Yêu cầu gửi lại</Button></div>)}
    </Card>
    <Card className="p-5 space-y-4"><h2 className="text-xl font-semibold">Nhiều đơn đã thanh toán cho cùng đăng ký</h2>
      <p className="text-sm text-muted">Báo cáo tối đa 50 đăng ký cần rà soát với sao kê ngân hàng. Dữ liệu được giữ nguyên để kiểm tra; việc hoàn tiền cần xử lý riêng.</p>
      {!data.paidDuplicates?.length && <p>Không phát hiện đơn trùng trong dữ liệu hiện tại.</p>}
      {data.paidDuplicates?.map(item => <div key={item._id} className="border-t border-border pt-3 space-y-2"><h3 className="font-semibold">{item.courseTitle}</h3>{item.checkouts.map(order => <p key={order._id} className="text-sm break-all">{order.reference} · {order.amount.toLocaleString('vi-VN')}đ · {date(order.paidAt)}</p>)}</div>)}
    </Card>
    <Modal isOpen={!!resend} onClose={() => !busy && setResend(null)} title="Gửi lại email đơn hàng">
      <p>Chỉ tiếp tục sau khi kiểm tra kết quả gửi trên Brevo và các file của đơn {resend?.reference}. Thao tác này tạo một lần gửi mới; khách có thể đã nhận email trước đó.</p>
      <div className="flex justify-end gap-3 mt-6"><Button variant="outline" disabled={busy} onClick={() => setResend(null)}>Hủy</Button><Button disabled={busy} onClick={() => action(`/payment-operations/emails/${resend._id}/resend`, 'Đã đưa email vào hàng đợi gửi lại.')}>Xác nhận gửi lại</Button></div>
    </Modal>
  </div>;
}
