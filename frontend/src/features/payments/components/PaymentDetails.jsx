import { useState } from 'react';
import { CheckCircle2, Copy, Clock3 } from 'lucide-react';
import { Button } from '../../../components/ui/index.jsx';
import CheckoutExpiry from './CheckoutExpiry.jsx';
import useCheckoutExpired from '../hooks/useCheckoutExpired.js';
import DeliveryNotice from './DeliveryNotice.jsx';

export default function PaymentDetails({ order: incoming }) {
  const [renewed, setRenewed] = useState(null);
  const order = incoming?.status === 'paid' || renewed?._id !== incoming?._id || new Date(incoming?.expiresAt || 0) >= new Date(renewed?.expiresAt || 0) ? incoming : renewed;
  const expired = useCheckoutExpired(order);
  const [notice, setNotice] = useState('');
  const [failedImage, setFailedImage] = useState('');
  const copy = async value => {
    try { await navigator.clipboard.writeText(String(value)); setNotice('Đã sao chép.'); }
    catch { setNotice('Không thể sao chép tự động. Bạn có thể chọn và sao chép thông tin bên dưới.'); }
  };
  if (!order) return null;
  if (expired) return <div className="space-y-4"><p className="text-center text-2xl font-semibold">{order.amount.toLocaleString('vi-VN')}đ</p><CheckoutExpiry order={order} onRenewed={setRenewed} /></div>;
  return <div className="space-y-5">
    <CheckoutExpiry order={order} onRenewed={setRenewed} />
    <div className="text-center"><p className="text-sm text-slate-500">{order.status === 'paid' ? 'Số tiền đã xác nhận' : 'Số tiền cần chuyển'}</p><p className="text-3xl font-semibold tracking-tight mt-1">{order.amount.toLocaleString('vi-VN')}đ</p>
      {order.discountAmount > 0 && <p className="text-sm text-slate-500 mt-2"><del>{order.originalAmount.toLocaleString('vi-VN')}đ</del> · Giảm {order.discountAmount.toLocaleString('vi-VN')}đ ({order.couponCode})</p>}
    </div>
    {order.status === 'paid' ? <div className="text-center rounded-lg bg-green-50 border border-green-100 p-6"><CheckCircle2 className="w-10 h-10 text-green-600 mx-auto mb-3" /><p role="status" className="text-green-800 text-lg font-semibold">Đã xác nhận thanh toán</p><p className="text-sm text-green-800 mt-2">{order.kind === 'tuition' ? 'Đã ghi nhận học phí tháng. Quyền học tự mở lại khi không còn khoản học phí quá hạn; không cần nhập mã khóa học. Biên nhận sẽ được gửi qua email.' : order.lineItems?.some(item => item.product) ? 'Mã tham gia khóa học và tất cả tài liệu, video đánh mẫu đã mua sẽ được gửi chung trong một email tới tài khoản của bạn. Kích hoạt khóa học tại trang chủ; tab / bản nhạc mở trực tiếp từ email.' : 'Mã tham gia sẽ được gửi đến email tài khoản của bạn. Vào mục Kích hoạt khóa học trên trang chủ để nhập mã và bắt đầu học.'}</p></div> : <>
      <div className="border border-slate-200 bg-white rounded-lg p-3 w-fit mx-auto">{order.qrUrl && failedImage !== order.qrUrl ? <img src={order.qrUrl} onError={() => setFailedImage(order.qrUrl)} alt="QR chuyển khoản ngân hàng" className="w-full max-w-64 aspect-square mx-auto" /> : <p className="text-sm text-slate-600 max-w-xs p-4">Ảnh QR chưa tải được. Bạn có thể chuyển khoản bằng thông tin bên dưới.</p>}</div>
      <dl className="rounded-lg bg-white border border-border divide-y divide-slate-200 text-sm">
        <div className="p-3 flex justify-between gap-3"><dt className="text-slate-500">Ngân hàng</dt><dd className="font-semibold text-right">{order.bank}</dd></div>
        <div className="p-3 flex justify-between gap-3 items-center"><dt className="text-slate-500">Số tài khoản</dt><dd className="flex items-center gap-2 font-semibold break-all">{order.accountNumber}<Button variant="ghost" size="sm" aria-label="Sao chép số tài khoản" onClick={() => copy(order.accountNumber)}><Copy className="h-4 w-4" /></Button></dd></div>
        {order.accountName && <div className="p-3 flex justify-between gap-3"><dt className="text-slate-500">Chủ tài khoản</dt><dd className="font-medium text-right">{order.accountName}</dd></div>}
        <div className="p-3"><dt className="text-slate-500 mb-2">Nội dung chuyển khoản</dt><dd className="flex justify-between items-center gap-2"><strong className="font-mono break-all">{order.reference}</strong><Button variant="ghost" size="sm" aria-label="Sao chép nội dung chuyển khoản" onClick={() => copy(order.reference)}><Copy className="h-4 w-4" /></Button></dd></div>
      </dl>
      <p className="flex items-center justify-center gap-2 text-sm text-blue-700"><Clock3 className="w-4 h-4" />Đang chờ xác nhận tự động</p>
      <p className="text-sm text-slate-500">Chuyển đúng số tiền và giữ nguyên nội dung. Nếu ngân hàng đã trừ tiền, hãy chờ cập nhật và không chuyển lại.</p>
    </>}
    <DeliveryNotice order={order} />
    {notice && <p role="status" className="text-sm text-blue-700">{notice}</p>}
  </div>;
}
