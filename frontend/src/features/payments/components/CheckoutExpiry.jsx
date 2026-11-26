import { Link } from 'react-router-dom';
import useCheckoutExpired from '../hooks/useCheckoutExpired.js';
export default function CheckoutExpiry({ order }) {
  const expired = useCheckoutExpired(order);
  if (!order || order.status === 'paid' || (!order.expiresAt && !expired)) return null;
  return <div className={`rounded-lg border p-4 text-sm space-y-3 ${expired ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-border text-slate-500'}`}>
    <p role="status">{expired ? 'Đơn đã hủy do quá 30 phút chưa hoàn tất thanh toán.' : `Hoàn tất thanh toán trước ${new Date(order.expiresAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (giờ Việt Nam). Đơn chưa thanh toán sẽ tự hủy sau 30 phút.`}</p>
    {expired && <><p>Không chuyển tiền theo QR cũ. Nếu ngân hàng đã trừ tiền, hãy liên hệ admin kèm mã đơn để đối soát; không chuyển lại. Đơn này không tự mở quyền học hoặc gửi tài liệu.</p><Link className="font-semibold underline" to="/contact">Liên hệ admin</Link></>}
  </div>;
}
