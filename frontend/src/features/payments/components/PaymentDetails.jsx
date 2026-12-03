import { useState } from 'react';
import { CheckCircle2, Copy, Clock3 } from 'lucide-react';
import { Button } from '../../../components/ui/index.jsx';
import CheckoutExpiry from './CheckoutExpiry.jsx';
import useCheckoutExpired from '../hooks/useCheckoutExpired.js';
import DeliveryNotice from './DeliveryNotice.jsx';
import PaymentStatus from './PaymentStatus.jsx';

export default function PaymentDetails({ order, onRefresh, checking, statusError, checkedAt }) {
  const expired = useCheckoutExpired(order);
  const [notice, setNotice] = useState('');
  const [failedImage, setFailedImage] = useState('');
  const copy = async value => {
    try { await navigator.clipboard.writeText(String(value)); setNotice('Đã sao chép.'); }
    catch { setNotice('Không thể sao chép tự động. Bạn có thể chọn và sao chép thông tin bên dưới.'); }
  };
  if (!order) return null;
  const status = <PaymentStatus onRefresh={onRefresh} checking={checking} error={statusError} checkedAt={checkedAt} />;
  if (expired) return <div className="space-y-4"><p className="text-center text-2xl font-semibold">{order.amount.toLocaleString('vi-VN')}đ</p><CheckoutExpiry order={order} />{status}</div>;
  if (order.paymentState === 'preparing') return <div className="space-y-4"><p role="status">Đang chuẩn bị thông tin thanh toán. Chưa chuyển tiền khi mã QR chưa sẵn sàng.</p>{status}</div>;
  if (order.status === 'pending' && !order.accountNumber) return <div className="space-y-4"><p role="status">Thông tin chuyển khoản BIDV chưa sẵn sàng. Vui lòng tải lại trạng thái trước khi chuyển tiền.</p>{status}</div>;
  return <div className="space-y-5">
    <CheckoutExpiry order={order} />
    <div className="text-center"><p className="text-sm text-slate-500">{order.status === 'paid' ? 'Số tiền đã xác nhận' : 'Số tiền cần chuyển'}</p><p className="text-3xl font-semibold tracking-tight mt-1">{order.amount.toLocaleString('vi-VN')}đ</p>
      {order.discountAmount > 0 && <p className="text-sm text-slate-500 mt-2"><del>{order.originalAmount.toLocaleString('vi-VN')}đ</del> · Giảm {order.discountAmount.toLocaleString('vi-VN')}đ ({order.couponCode})</p>}
    </div>
    {order.status === 'paid' ? <div className="text-center rounded-lg bg-green-50 border border-green-100 p-6"><CheckCircle2 className="w-10 h-10 text-green-600 mx-auto mb-3" /><p role="status" className="text-green-800 text-lg font-semibold">Đã xác nhận thanh toán</p><p className="text-sm text-green-800 mt-2">{order.lineItems?.some(item => item.product) ? 'Mã tham gia khóa học và tất cả tài liệu, video đánh mẫu đã mua sẽ được gửi chung trong một email tới tài khoản của bạn. Kích hoạt khóa học tại trang chủ; tab / bản nhạc mở trực tiếp từ email.' : 'Mã tham gia sẽ được gửi đến email tài khoản của bạn. Vào mục Kích hoạt khóa học trên trang chủ để nhập mã và bắt đầu học.'}</p></div> : <>
      <div className="border border-slate-200 bg-white rounded-lg p-3 w-fit mx-auto">{order.qrUrl && failedImage !== order.qrUrl ? <img src={order.qrUrl} onError={() => setFailedImage(order.qrUrl)} alt="QR chuyển khoản ngân hàng" className="w-full max-w-64 aspect-square mx-auto" /> : <div className="text-sm text-slate-600 max-w-xs p-3 space-y-3"><p role="status">Ảnh QR chưa tải được. Bạn có thể chuyển khoản bằng thông tin bên dưới.</p>{order.qrUrl && <Button variant="secondary" size="sm" onClick={() => setFailedImage('')}>Thử tải lại QR</Button>}</div>}</div>
      <dl className="rounded-lg bg-white border border-border divide-y divide-slate-200 text-sm">
        <div className="p-3 flex flex-col sm:flex-row justify-between gap-2"><dt className="text-slate-500 shrink-0">Ngân hàng</dt><dd className="font-semibold sm:text-right min-w-0 break-words [overflow-wrap:anywhere]">{order.bank}</dd></div>
        <div className="p-3 flex flex-col sm:flex-row justify-between gap-2 sm:items-center"><dt className="text-slate-500 shrink-0">Số tài khoản ảo (VA)</dt><dd className="flex items-center justify-between sm:justify-end gap-2 font-semibold min-w-0"><span className="min-w-0 break-all">{order.accountNumber}</span><Button variant="ghost" size="sm" aria-label="Sao chép số tài khoản" onClick={() => copy(order.accountNumber)}><Copy className="h-4 w-4" /></Button></dd></div>
        {order.accountName && <div className="p-3 flex flex-col sm:flex-row justify-between gap-2"><dt className="text-slate-500 shrink-0">Chủ tài khoản</dt><dd className="font-medium sm:text-right min-w-0 break-words [overflow-wrap:anywhere]">{order.accountName}</dd></div>}
        <div className="p-3"><dt className="text-slate-500 mb-2">Nội dung chuyển khoản</dt><dd className="flex justify-between items-center gap-2"><strong className="font-mono break-all">{order.reference}</strong><Button variant="ghost" size="sm" aria-label="Sao chép nội dung chuyển khoản" onClick={() => copy(order.reference)}><Copy className="h-4 w-4" /></Button></dd></div>
      </dl>
      <p role="status" className="flex items-center justify-center gap-2 text-sm text-blue-700"><Clock3 className="w-4 h-4 shrink-0" />Đang chờ xác nhận tự động</p>
      <p className="text-sm text-slate-500">Chuyển đúng số tiền vào VA BIDV hiển thị ở trên và giữ nguyên nội dung. Nếu ngân hàng đã trừ tiền, hãy chờ cập nhật và không chuyển lại.</p>
    </>}
    <DeliveryNotice order={order} />
    {status}
    {notice && <p role="status" className="text-sm text-blue-700">{notice}</p>}
  </div>;
}
