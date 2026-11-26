import { useCallback, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Card, Modal } from '../../../components/ui/index.jsx';
import CouponForm from '../../payments/components/CouponForm.jsx';
import PaymentDetails from '../../payments/components/PaymentDetails.jsx';
import { onlineService } from '../api/online.js';
import usePolling from '../../../hooks/usePolling.js';

export default function CoursePurchases({ onPaymentChanged }) {
  const [params] = useSearchParams();
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [checkedAt, setCheckedAt] = useState(null);
  const [selected, setSelected] = useState(null);
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const statuses = useRef('');
  const requestNumber = useRef({ value: 0 });
  const fetchPurchases = useCallback(async (config = {}) => {
    const request = ++requestNumber.current.value;
    setChecking(true);
    try {
      const { data } = await onlineService.mine(config);
      if (config.signal?.aborted || request !== requestNumber.current.value) return;
      const selfPaced = data.filter(item => item.enrollmentType === 'online_self_paced' && item.status !== 'cancelled');
      const signature = selfPaced.map(item => `${item._id}:${item.checkout?.status}`).join('|');
      if (statuses.current && statuses.current !== signature) onPaymentChanged();
      statuses.current = signature; setItems(selfPaced); setLoadError(''); setCheckedAt(Date.now());
      return selfPaced.some(item => !item.activatedAt && !['paid', 'cancelled'].includes(item.checkout?.status));
    } catch (err) { if (!config.signal?.aborted && request === requestNumber.current.value) setLoadError(err.response?.data?.message || 'Không thể tải đăng ký khóa tự học.'); }
    finally { if (!config.signal?.aborted && request === requestNumber.current.value) { setLoading(false); setChecking(false); } }
  }, [onPaymentChanged]);
  const load = usePolling(fetchPurchases);
  const pending = [...items.filter(item => !item.activatedAt && item.checkout?.status !== 'paid').reduce((groups, item) => {
    const key = item.checkout?.status === 'cancelled' ? item._id : item.checkout?._id || item._id;
    const group = groups.get(key) || { ...item, titles: [] };
    group.titles.push(item.course?.title || 'Khóa học đã ngừng cung cấp'); groups.set(key, group); return groups;
  }, new Map()).values()];
  const shownOrder = order && (items.find(item => item.checkout?._id === order._id)?.checkout || order);
  const create = async () => {
    setBusy(true); setError('');
    try { const { data } = await onlineService.checkout(selected._id, quote ? { couponCode: quote.code } : {}); setOrder(data); onPaymentChanged(); await load(); }
    catch (err) { setError(err.response?.data?.message || 'Không thể tạo mã QR. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  return <section aria-label="Thanh toán khóa tự học" className="space-y-3">
    {loading && <p role="status" className="text-sm text-slate-500">Đang kiểm tra đăng ký khóa tự học...</p>}
    {loadError && <div role="alert" className="text-red-600"><p>{loadError}</p><Button variant="secondary" size="sm" onClick={load}>Tải lại đăng ký</Button></div>}
    {error && !selected && <div role="alert" className="text-red-600"><p>{error}</p><Button variant="secondary" size="sm" onClick={load}>Tải lại đăng ký</Button></div>}
    {!!pending.length && <h2 className="text-lg font-semibold">Đăng ký chờ thanh toán</h2>}
    {pending.map(item => <Card key={item.checkout?.status === 'cancelled' ? item._id : item.checkout?._id || item._id} className={`p-5 space-y-3 ${params.get('enrollment') === item._id ? 'ring-2 ring-blue-200' : ''}`}>
      <p className="font-semibold">{item.titles.join(' · ')}</p><p className="text-sm text-slate-500">{item.checkout?.status === 'cancelled' ? 'Đơn trước đã hủy do quá hạn. Nếu chưa chuyển tiền, bạn có thể tạo đơn mới.' : 'Chờ thanh toán QR để nhận mã khóa học qua email.'}</p>
      <Button size="sm" disabled={busy} onClick={() => { setSelected(item); setOrder(item.checkout?.status === 'cancelled' ? null : item.checkout || null); setQuote(null); setError(''); }}>{item.checkout?.status === 'cancelled' ? 'Tạo thanh toán mới' : 'Thanh toán QR'}</Button>
    </Card>)}
    <Modal isOpen={!!selected} busy={busy} onClose={() => { if (!busy) { setSelected(null); setOrder(null); } }} title="Thanh toán khóa tự học">
      {shownOrder ? <PaymentDetails order={shownOrder} onRefresh={load} checking={checking} statusError={loadError} checkedAt={checkedAt} /> : selected && <div className="space-y-4"><p className="font-semibold">{selected.titles.join(' · ')}</p><CouponForm key={selected._id} courseId={selected.course?._id} onChange={setQuote} onBusyChange={setCouponBusy} disabled={busy} returnTo="/student/orders" /><p className="text-xl font-bold">Thanh toán: {Number(quote?.finalAmount ?? selected.course?.price ?? 0).toLocaleString('vi-VN')}đ</p><Button loading={busy} disabled={couponBusy} onClick={create}>Tạo mã QR thanh toán</Button></div>}
      {error && <p role="alert" className="mt-3 text-red-600">{error}</p>}
    </Modal>
  </section>;
}
