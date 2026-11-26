import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/context.js';
import { couponService } from '../api/coupon.js';
import { Button, Input } from '../../../components/ui/index.jsx';

export default function CouponForm({ courseId, items, onChange, onBusyChange, disabled = false, returnTo = '/student/orders' }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [applied, setApplied] = useState('');
  const { isAuthenticated, isCustomer } = useAuth();
  const navigate = useNavigate();
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const apply = async () => {
    if (!isAuthenticated) return navigate('/login', { state: { from: returnTo } });
    if (!isCustomer) return setError('Vui lòng dùng tài khoản mua khóa học.');
    setBusy(true); onBusyChange?.(true); setError(''); onChange(null); setApplied('');
    try {
      const { data } = await couponService.validate({ code: code.trim(), ...(items ? { items } : { courseId }) });
      if (active.current) { onChange(data); setApplied(data.code); }
    } catch (err) { if (active.current) setError(err.response?.data?.message || 'Không thể áp dụng mã giảm giá.'); }
    finally { if (active.current) { setBusy(false); onBusyChange?.(false); } }
  };
  return <div className="space-y-2 text-left">
    <div className="flex flex-wrap items-end gap-2">
      <Input containerClassName="flex-1 min-w-40" label="Nhập mã giảm giá" aria-label="Mã giảm giá" maxLength={40} value={code} disabled={busy || disabled}
        onChange={e => { setCode(e.target.value.toUpperCase()); setApplied(''); setError(''); onChange(null); }} />
      <Button type="button" variant="outline" loading={busy} disabled={!code.trim() || disabled} onClick={apply}>Áp dụng</Button>
    </div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {applied && <p role="status" className="text-sm text-green-700">Đã áp dụng mã {applied}.</p>}
  </div>;
}
