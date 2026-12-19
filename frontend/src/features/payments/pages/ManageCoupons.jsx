import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Select, Modal, Table, Badge } from '../../../components/ui/index.jsx';
import { couponService } from '../api/coupon.js';
import { courseService } from '../../courses/api/course.js';

const initial = { code: '', discountType: 'percentage', discountValue: 20, minOrderAmount: 0, maxDiscount: '', usageLimit: '', applicableCourses: [], startDate: '', endDate: '' };
const localDate = value => {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const money = value => `${Number(value).toLocaleString('vi-VN')}đ`;

export default function ManageCoupons() {
  const [coupons, setCoupons] = useState([]);
  const [courses, setCourses] = useState([]);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(Date.now);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const [c, all] = await Promise.all([couponService.getAll(), courseService.getAll()]); setCoupons(c.data); setCourses(all.data); }
    catch (err) { setError(err.response?.data?.message || 'Không thể tải mã giảm giá.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const field = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const open = coupon => {
    setFormError(''); setNotice('');
    setForm(coupon ? { ...coupon, maxDiscount: coupon.maxDiscount ?? '', usageLimit: coupon.usageLimit ?? '',
      startDate: localDate(coupon.startDate), endDate: localDate(coupon.endDate), applicableCourses: coupon.applicableCourses.map(course => course._id || course) } : { ...initial });
  };
  const action = async task => {
    setBusy(true); setError(''); setNotice('');
    try { await task(); setNotice('Đã cập nhật mã giảm giá.'); await load(); }
    catch (err) { setError(err.response?.data?.message || 'Không thể thực hiện.'); }
    finally { setBusy(false); }
  };
  const save = async e => {
    e.preventDefault(); setBusy(true); setFormError('');
    try {
      const data = Object.fromEntries(Object.keys(initial).map(key => [key, form[key]]));
      for (const key of ['discountValue', 'minOrderAmount', 'maxDiscount', 'usageLimit']) data[key] = data[key] === '' ? null : Number(data[key]);
      for (const key of ['startDate', 'endDate']) data[key] = data[key] ? new Date(data[key]).toISOString() : null;
      if (form._id) await couponService.update(form._id, data); else await couponService.create(data);
      setForm(null); setNotice('Lưu mã giảm giá thành công.'); await load();
    } catch (err) { setFormError(err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Không thể lưu mã.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <PageHeader title={<>Quản lý mã giảm giá</>} description={<>Mỗi học viên được sử dụng một lần cho mỗi mã.</>} actions={<><Button onClick={() => open(null)} disabled={loading || busy}>Thêm mã giảm giá</Button></>} />
    {error && <div role="alert" className="text-red-600 space-y-2"><p>{error}</p><Button variant="secondary" onClick={load}>Tải lại</Button></div>}
    {notice && <p role="status" className="text-green-700">{notice}</p>}
    <Table loading={loading} data={coupons} columns={[
      { key: 'code', title: 'Mã' },
      { key: 'discountType', title: 'Loại', render: value => value === 'percentage' ? 'Phần trăm' : 'Số tiền' },
      { key: 'discountValue', title: 'Giá trị', render: (value, row) => row.discountType === 'percentage' ? `${value}%${row.maxDiscount != null ? ` (tối đa ${money(row.maxDiscount)})` : ''}` : money(value) },
      { key: 'endDate', title: 'Hết hạn', render: value => value ? new Date(value).toLocaleString('vi-VN') : 'Không giới hạn' },
      { key: 'usedCount', title: 'Đã dùng / Tổng', render: (value, row) => `${value} / ${row.usageLimit ?? '∞'}` },
      { key: 'status', title: 'Trạng thái', render: (_, row) => {
        const expired = row.endDate && new Date(row.endDate).getTime() <= now;
        const exhausted = row.usageLimit != null && row.usedCount >= row.usageLimit;
        const notStarted = row.startDate && new Date(row.startDate).getTime() > now;
        const label = expired ? 'Hết hạn' : exhausted ? 'Hết lượt sử dụng' : notStarted ? 'Chưa đến hạn' : 'Còn hạn';
        return <Badge variant={expired || exhausted ? 'default' : notStarted ? 'default' : 'success'}>{label}</Badge>;
      } },
      { key: '_id', title: 'Thao tác', render: (_, row) => <div className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => open(row)}>Sửa</Button><Button size="sm" variant="danger" disabled={busy} onClick={() => { if (confirm(`Xóa mã ${row.code}?`)) action(() => couponService.delete(row._id)); }}>Xóa</Button></div> },
    ]} />
    <Modal isOpen={!!form} onClose={() => !busy && setForm(null)} title={form?._id ? 'Sửa mã giảm giá' : 'Thêm mã giảm giá'} size="lg">
      {form && <form onSubmit={save} className="space-y-4">
        <Input label="Mã giảm giá" required minLength={2} maxLength={40} pattern="[A-Za-z0-9_-]+" value={form.code} onChange={e => field('code', e.target.value.toUpperCase())} />
        <div className="grid sm:grid-cols-2 gap-4">
          <Select label="Loại giảm" value={form.discountType} onChange={e => field('discountType', e.target.value)} options={[{ value: 'percentage', label: 'Phần trăm (%)' }, { value: 'fixed', label: 'Số tiền (VNĐ)' }]} />
          <Input label="Giá trị giảm" type="number" min="0" max={form.discountType === 'percentage' ? 100 : Number.MAX_SAFE_INTEGER} step={form.discountType === 'percentage' ? '0.01' : '1'} required value={form.discountValue} onChange={e => field('discountValue', e.target.value)} />
          <Input label="Đơn tối thiểu (VNĐ)" type="number" min="0" step="1" required value={form.minOrderAmount} onChange={e => field('minOrderAmount', e.target.value)} />
          <Input label="Giảm tối đa cho mã % (để trống: không giới hạn)" type="number" min="0" step="1" value={form.maxDiscount} onChange={e => field('maxDiscount', e.target.value)} />
          <Input label="Tổng lượt dùng (để trống: không giới hạn)" type="number" min="1" step="1" value={form.usageLimit} onChange={e => field('usageLimit', e.target.value)} />
          <Input label="Bắt đầu" type="datetime-local" value={form.startDate} onChange={e => field('startDate', e.target.value)} />
          <Input label="Kết thúc" type="datetime-local" min={form.startDate || undefined} value={form.endDate} onChange={e => field('endDate', e.target.value)} />
        </div>
        <fieldset className="border rounded-xl p-4 max-h-52 overflow-y-auto space-y-2"><legend className="text-sm font-medium px-2">Khóa học áp dụng (không chọn: tất cả)</legend>
          {courses.map(course => <label key={course._id} className="flex gap-2 text-sm"><input type="checkbox" checked={form.applicableCourses.includes(course._id)} onChange={e => field('applicableCourses', e.target.checked ? [...form.applicableCourses, course._id] : form.applicableCourses.filter(id => id !== course._id))} />{course.title}</label>)}
        </fieldset>
        {formError && <p role="alert" className="text-red-600">{formError}</p>}
        <div className="flex flex-wrap justify-end gap-3"><Button type="button" variant="secondary" disabled={busy} onClick={() => setForm(null)}>Hủy</Button><Button type="submit" loading={busy}>Lưu mã giảm giá</Button></div>
      </form>}
    </Modal>
  </div>;
}
