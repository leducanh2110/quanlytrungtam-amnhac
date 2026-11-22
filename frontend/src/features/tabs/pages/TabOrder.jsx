import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { tabStore, readPurchases } from '../api/tabStore.js';
import { Button, Card } from '../../../components/ui/index.jsx';
import SEO from '../../../components/SEO.jsx';
import CheckoutExpiry from '../../payments/components/CheckoutExpiry.jsx';
import useCheckoutExpired from '../../payments/hooks/useCheckoutExpired.js';
import DeliveryNotice from '../../payments/components/DeliveryNotice.jsx';
import { useCart } from '../../cart/context.js';
import { useAuth } from '../../auth/context.js';

export default function TabOrder() {
  const { id } = useParams();
  const { removeFromCart } = useCart();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [failedQr, setFailedQr] = useState('');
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
  useEffect(() => {
    if (!canRead || authLoading) return;
    let active = true; let timer;
    const poll = async () => {
      try {
        const { data } = await tabStore.order(id, token);
        if (active) { setOrder(data); setError(''); if (!data.emailSentAt) timer = setTimeout(poll, 5000); }
      } catch (err) {
        if (!active || err.code === 'ERR_CANCELED') return;
        setError(err.response?.data?.message || 'Chưa thể cập nhật trạng thái. Hệ thống sẽ thử lại.');
        if ([401, 403, 404].includes(err.response?.status)) setOrder(null);
        else timer = setTimeout(poll, 10000);
      }
    };
    poll(); return () => { active = false; clearTimeout(timer); };
  }, [id, token, canRead, authLoading]);
  const resend = async () => {
    setBusy(true); setNotice('');
    try { const { data } = await tabStore.resend(id, token); setNotice(data.message); }
    catch (err) { setNotice(err.response?.data?.message || 'Không thể gửi lại. Vui lòng thử sau.'); }
    finally { setBusy(false); }
  };
  return <div className="page-shell !max-w-2xl space-y-5"><SEO title="Đơn mua tab & bản nhạc | DAT music center" /><Link to="/tabs" className="text-blue-600">← Tab & bản nhạc</Link><h1 className="page-heading">Đơn mua tab / bản nhạc</h1>
    {authLoading ? <p>Đang xác minh tài khoản...</p> : !canRead ? <Card className="p-6">Bạn cần đăng nhập đúng tài khoản đã mua hoặc mở đơn trong phiên thanh toán của mình. Tài liệu đã mua vẫn được gửi qua email. Nếu cần hỗ trợ, liên hệ admin và cung cấp mã giao dịch ngân hàng.</Card> : <>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {!order || order._id !== id ? !error && <p>Đang tải đơn...</p> : <Card className="p-5 sm:p-8 space-y-5">
        <div><h2 className="text-xl font-semibold break-words">{order.lineItems?.length > 1 ? `${order.lineItems.length} tab / bản nhạc` : order.productTitle}</h2><p className="mt-2 text-gray-500">Email nhận tài liệu: <strong className="break-all">{order.customerEmail}</strong></p><p className="text-sm mt-2">Mã đơn: <span className="break-all font-mono">{order.reference}</span></p></div>
        {!!order.lineItems?.length && <ul aria-label="Sản phẩm trong đơn" className="divide-y divide-border border-y border-border text-sm">{order.lineItems.map((item, index) => <li key={item.product || index} className="flex justify-between gap-4 py-3"><span className="min-w-0 break-words">{item.title}</span><span className="shrink-0">{Number(item.price).toLocaleString('vi-VN')}đ</span></li>)}</ul>}
        <CheckoutExpiry order={order} guestToken={token} onRenewed={data => setOrder(old => ({ ...old, ...data }))} />
        {order.status === 'paid' ? <div className="bg-green-50 rounded-xl p-5 space-y-3"><h3 className="font-semibold text-green-700">Đã xác nhận thanh toán</h3><p>{deliveryMessage}</p><DeliveryNotice order={order} /><Button variant="outline" loading={busy} onClick={resend}>Gửi lại tài liệu qua email</Button></div> : expired ? null : <>
          {order.qrUrl && failedQr !== order.qrUrl ? <img src={order.qrUrl} onError={() => setFailedQr(order.qrUrl)} alt="QR chuyển khoản mua tab / bản nhạc" className="w-full max-w-64 aspect-square h-auto mx-auto" /> : <p role="status" className="bg-surface-muted rounded-lg p-4 text-sm text-slate-600">Ảnh QR chưa tải được. Bạn có thể chuyển khoản theo thông tin ngân hàng, số tiền và nội dung bên dưới.</p>}<p className="text-3xl font-semibold tracking-tight text-center">{order.amount.toLocaleString('vi-VN')}đ</p><div className="text-center space-y-1"><p className="break-words">{order.bank} · {order.accountNumber}</p><p>{order.accountName}</p></div><p className="text-sm text-gray-600">Quét QR, chuyển đúng số tiền và giữ nguyên nội dung <strong className="break-all">{order.reference}</strong>. Trang tự cập nhật khi SePay xác nhận giao dịch. Không cần đăng nhập hoặc gửi ảnh minh chứng.</p><p className="text-sm text-gray-500">Giữ tab thanh toán này trong lúc chờ xác nhận. Tài liệu sẽ được gửi tới email đã nhập. Không thanh toán lại nếu ngân hàng đã trừ tiền.</p>
        </>}
        {notice && <p role="status" className="text-blue-700">{notice}</p>}
      </Card>}
    </>}
  </div>;
}
