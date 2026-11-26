import { useSyncExternalStore } from 'react';
import { Button } from '../../../components/ui/index.jsx';

const subscribe = callback => {
  window.addEventListener('online', callback); window.addEventListener('offline', callback);
  return () => { window.removeEventListener('online', callback); window.removeEventListener('offline', callback); };
};

export default function PaymentStatus({ onRefresh, checking = false, error = '', checkedAt }) {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  if (!onRefresh && !error) return null;
  return <div className="space-y-3 rounded-lg border border-border p-4 min-w-0" data-payment-status aria-busy={checking || undefined}>
    {(!online || error) && <div role="alert" className="text-sm text-amber-900 space-y-2 break-words [overflow-wrap:anywhere]">
      <p>{!online ? 'Thiết bị đang mất kết nối mạng. Trạng thái hiển thị là lần cập nhật gần nhất.' : error}</p>
      <p>Nếu ngân hàng đã trừ tiền, không chuyển lại. Kiểm tra trạng thái hoặc nhắn admin kèm mã đơn.</p>
    </div>}
    {checkedAt && <p className="text-xs text-slate-500">Lần kiểm tra gần nhất: {new Date(checkedAt).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (giờ Việt Nam).</p>}
    {onRefresh && <Button variant="secondary" loading={checking} className="w-full sm:w-auto" onClick={onRefresh}>{checking ? 'Đang kiểm tra...' : 'Kiểm tra trạng thái'}</Button>}
    <p className="text-xs text-slate-500">Kiểm tra trạng thái chỉ tải lại đơn hiện tại, không tạo thanh toán mới.</p>
  </div>;
}
