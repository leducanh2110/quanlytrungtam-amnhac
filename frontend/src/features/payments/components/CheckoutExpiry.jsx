import { useState } from 'react';
import axios from 'axios';
import api from '../../../lib/http.js';
import { Button } from '../../../components/ui/index.jsx';
import useCheckoutExpired from '../hooks/useCheckoutExpired.js';
export default function CheckoutExpiry({ order, guestToken, onRenewed }) {
  const expired = useCheckoutExpired(order);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  if (!order?.expiresAt || order.status === 'paid') return null;
  const renew = async () => {
    setBusy(true); setError('');
    try {
      const url = `/checkouts/${order._id}/renew`;
      const { data } = guestToken ? await axios.post(`/api${url}`, {}, { headers: { 'X-Order-Token': guestToken } }) : await api.post(url, {});
      onRenewed(data);
    } catch (err) { setError(err.response?.data?.message || 'Không thể gia hạn QR. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  return <div className={`rounded-lg border p-4 text-sm space-y-3 ${expired ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-border text-slate-500'}`}>
    <p role="status">{expired ? 'Mã QR đã hết hạn.' : `QR có hiệu lực đến ${new Date(order.expiresAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (giờ Việt Nam).`}</p>
    {expired && <><p>Nếu đã chuyển tiền, hãy chờ hệ thống xác nhận và không chuyển lại. Giao dịch đến muộn vẫn được đối chiếu với đơn này.</p><Button variant="secondary" loading={busy} onClick={renew}>Gia hạn QR thêm 30 phút</Button></>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
