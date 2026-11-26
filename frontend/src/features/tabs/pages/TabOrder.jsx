import { useCallback, useEffect, useState } from 'react';
import usePaymentPolling from '../../payments/hooks/usePaymentPolling.js';
import { Link, useParams } from 'react-router-dom';
import { tabStore, readPurchases } from '../api/tabStore.js';
import { Button, Card } from '../../../components/ui/index.jsx';
import SEO from '../../../components/SEO.jsx';
import PaymentDetails from '../../payments/components/PaymentDetails.jsx';
import PaymentStatus from '../../payments/components/PaymentStatus.jsx';
import useCheckoutExpired from '../../payments/hooks/useCheckoutExpired.js';
import DeliveryNotice from '../../payments/components/DeliveryNotice.jsx';
import { useCart } from '../../cart/context.js';
import { useAuth } from '../../auth/context.js';

export default function TabOrder() {
  const { id } = useParams();
  const { removeFromCart } = useCart();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [order, setOrder] = useState(null);
  const [notice, setNotice] = useState('');
  const [resendError, setResendError] = useState('');
  const [busy, setBusy] = useState(false);
  const token = readPurchases().find(item => item.id === id)?.token;
  const canRead = isAuthenticated || !!token;
  const expired = useCheckoutExpired(order);
  const deliveryMessage = order?.emailDeliveryState === 'uncertain'
    ? 'Chưa xác định được kết quả gửi email. Admin sẽ kiểm tra và hỗ trợ giao tài liệu.'
    : order?.emailSentAt ? 'Đã gửi một email tổng hợp chứa các liên kết tài liệu và video đánh mẫu đã mua. Kiểm tra cả thư mục Spam.'
      : 'Hệ thống đang chuẩn bị email tổng hợp. Đơn đã thanh toán vẫn được giữ nếu dịch vụ email tạm lỗi.';
  useEffect(() => {
    if (order?.status === 'paid') for (const item of order.lineItems || []) {
      if (item.product) removeFromCart(String(item.product), 'tab');
    }
  }, [order, removeFromCart]);
  const fetchOrder = useCallback(config => tabStore.order(id, token, config), [id, token]);
  const unavailable = useCallback(() => setOrder(null), []);
  const payment = usePaymentPolling(fetchOrder, { enabled: canRead && !authLoading, requestKey: `${id}:${token}`,
    immediate: true, onUpdate: setOrder, onUnavailable: unavailable, watchDelivery: true });
  const resend = async () => {
    setBusy(true); setNotice(''); setResendError('');
    try { const { data } = await tabStore.resend(id, token); setNotice(data.message); await payment.refresh(); }
    catch (err) { setResendError(err.response?.data?.message || 'Không thể gửi lại. Vui lòng thử sau.'); }
    finally { setBusy(false); }
  };
  return <div className="page-shell !max-w-2xl space-y-5"><SEO title="Đơn mua tab & bản nhạc | DAT music center" /><Link to="/tabs" className="text-blue-600">← Tab & bản nhạc</Link><h1 className="page-heading">Đơn mua tab / bản nhạc</h1>
    {authLoading ? <p role="status">Đang xác minh tài khoản...</p> : !canRead ? <Card className="p-6 space-y-4"><p>Bạn cần đăng nhập đúng tài khoản đã mua hoặc mở đơn trong phiên thanh toán của mình. Tài liệu đã mua vẫn được gửi qua email. Nếu cần hỗ trợ, liên hệ admin và cung cấp mã giao dịch ngân hàng.</p><Link className="link-button" to="/login" state={{ from: `/tabs/orders/${id}` }}>Đăng nhập để xem đơn</Link><Link className="block text-primary underline" to="/contact">Nhắn admin</Link></Card> : <>
      {!order || order._id !== id ? <><p role="status">{payment.error ? 'Chưa tải được đơn hàng.' : 'Đang tải đơn...'}</p><PaymentStatus onRefresh={payment.refresh} checking={payment.checking} error={payment.error} checkedAt={payment.checkedAt} /></> : <Card className="p-5 sm:p-8 space-y-5">
        <div><h2 className="text-xl font-semibold break-words">{order.lineItems?.length > 1 ? `${order.lineItems.length} tab / bản nhạc` : order.productTitle}</h2><p className="mt-2 text-gray-500">Email nhận tài liệu: <strong className="break-all">{order.customerEmail}</strong></p><p className="text-sm mt-2">Mã đơn: <span className="break-all font-mono">{order.reference}</span></p></div>
        {!!order.lineItems?.length && <ul aria-label="Sản phẩm trong đơn" className="divide-y divide-border border-y border-border text-sm">{order.lineItems.map((item, index) => <li key={item.product || index} className="flex justify-between gap-4 py-3"><span className="min-w-0 break-words">{item.title}</span><span className="shrink-0">{Number(item.price).toLocaleString('vi-VN')}đ</span></li>)}</ul>}
        {order.status === 'paid' ? <><div className="bg-green-50 rounded-xl p-5 space-y-3"><h3 role="status" className="font-semibold text-green-700">Đã xác nhận thanh toán</h3><p>{deliveryMessage}</p><DeliveryNotice order={order} /><Button variant="outline" loading={busy} onClick={resend}>Gửi lại tài liệu qua email</Button></div><PaymentStatus onRefresh={payment.refresh} checking={payment.checking} error={payment.error} checkedAt={payment.checkedAt} /></> : <PaymentDetails key={order._id} order={order} onRefresh={payment.refresh} checking={payment.checking} statusError={payment.error} checkedAt={payment.checkedAt} />}
        {expired && <Link className="block font-semibold text-primary underline" to="/tabs">Chọn tab và tạo đơn mới</Link>}
        {notice && <p role="status" className="text-blue-700">{notice}</p>}
        {resendError && <p role="alert" className="text-red-700">{resendError} Bạn có thể thử lại nút gửi tài liệu; không thanh toán lại.</p>}
      </Card>}
    </>}
  </div>;
}
