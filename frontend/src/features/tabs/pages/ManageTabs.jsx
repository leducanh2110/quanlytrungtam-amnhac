import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useState } from 'react';
import { Button, Input, Modal, Table } from '../../../components/ui/index.jsx';
import { tabStore } from '../api/tabStore.js';
import usePolling from '../../../hooks/usePolling.js';

const initial = { title: '', description: '', category: 'tab', price: 0, demoVideoUrl: '', active: true };
export default function ManageTabs() {
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [form, setForm] = useState(null);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const fetchTabs = useCallback(async config => {
    try { const [p, o] = await Promise.all([tabStore.adminList(config), tabStore.adminOrders(config)]); if (!config.signal.aborted) { setProducts(p.data); setOrders(o.data); } }
    catch (err) { if (!config.signal.aborted) setError(err.response?.data?.message || 'Không thể tải dữ liệu.'); }
    finally { if (!config.signal.aborted) setLoading(false); }
  }, []);
  const load = usePolling(fetchTabs, { interval: 15000 });
  const field = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const save = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const data = new FormData();
      for (const key of Object.keys(initial)) data.append(key, form[key]);
      if (file) data.append('tabFile', file);
      await tabStore.save(form._id, data); setForm(null); await load();
    } catch (err) { setError(err.response?.data?.message || 'Không thể lưu sản phẩm.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-8"><PageHeader title={<>Bán tab & bản nhạc</>} description={<>Khách mua bằng email, thanh toán QR và nhận tài liệu tự động.</>} actions={<><Button onClick={() => { setForm({ ...initial }); setFile(null); setError(''); }}>Thêm sản phẩm</Button></>} />
    {error && <p role="alert" className="text-red-600">{error}</p>}
    <Table loading={loading} data={products} columns={[
      { key: 'title', title: 'Tên sản phẩm' }, { key: 'category', title: 'Loại', render: v => v === 'sheet' ? 'Bản nhạc' : 'Tab guitar' },
      { key: 'price', title: 'Giá', render: v => `${v.toLocaleString('vi-VN')}đ` }, { key: 'active', title: 'Hiển thị', render: v => v ? 'Đang bán' : 'Ẩn' },
      { key: '_id', title: '', render: (_, row) => <Button size="sm" variant="outline" onClick={() => { setForm({ ...row }); setFile(null); setError(''); }}>Sửa</Button> },
    ]} />
    <div><h2 className="text-xl font-semibold mb-4">Đơn mua gần nhất (500 đơn)</h2><Table loading={loading} data={orders} columns={[
      { key: 'productTitle', title: 'Sản phẩm' }, { key: 'customerEmail', title: 'Email nhận tài liệu' },
      { key: 'kind', title: 'Loại đơn', render: value => value === 'cart' ? 'Khóa học & tab (tổng đơn)' : 'Tab / bản nhạc' },
      { key: 'reference', title: 'Mã đơn' }, { key: 'amount', title: 'Số tiền', render: v => `${v.toLocaleString('vi-VN')}đ` },
      { key: 'status', title: 'Thanh toán', render: v => v === 'paid' ? 'Đã xác nhận' : 'Chờ chuyển khoản' },
      { key: 'emailSentAt', title: 'Giao tài liệu', render: (v, row) => v ? 'Đã gửi email' : row.status === 'paid' ? `Chờ gửi (${row.emailAttempts} lần thử)` : '—' },
    ]} /></div>
    <Modal isOpen={!!form} onClose={() => !busy && setForm(null)} title={form?._id ? 'Sửa tab / bản nhạc' : 'Thêm tab / bản nhạc'} size="lg">
      {form && <form onSubmit={save} className="space-y-4">
        <Input label="Tên sản phẩm" required maxLength={200} value={form.title} onChange={e => field('title', e.target.value)} />
        <label className="block text-sm font-medium">Mô tả<textarea className="block border rounded-xl p-3 w-full mt-2" rows={3} maxLength={5000} value={form.description} onChange={e => field('description', e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-4"><label className="block text-sm font-medium">Loại<select className="block border rounded-xl p-3 w-full mt-2" value={form.category} onChange={e => field('category', e.target.value)}><option value="tab">Tab guitar</option><option value="sheet">Bản nhạc</option></select></label><Input label="Giá (VNĐ)" type="number" required min="0" step="1" value={form.price} onChange={e => field('price', e.target.value)} /></div>
        <label className="block text-sm font-medium">File tab / bản nhạc (tối đa 15 MB)<input className="block mt-2" type="file" accept=".pdf,.png,.jpg,.jpeg,.gp,.gp3,.gp4,.gp5,.gpx" required={!form._id} onChange={e => setFile(e.target.files?.[0] || null)} /></label>
        {form.tabFilename && <p className="text-sm text-gray-500">Đã có tài liệu. Chọn file mới nếu muốn thay thế; đơn cũ vẫn nhận file đã mua.</p>}
        <Input label="Link video đánh mẫu (HTTPS)" type="url" required value={form.demoVideoUrl} onChange={e => field('demoVideoUrl', e.target.value)} placeholder="https://..." />
        <p className="text-sm text-gray-500">Video phải mở được cho khách từ liên kết. File tab được lưu riêng, chỉ gửi liên kết tải sau khi thanh toán.</p>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={e => field('active', e.target.checked)} />Đang bán</label>
        {error && <p role="alert" className="text-red-600">{error}</p>}<Button type="submit" loading={busy}>Lưu sản phẩm</Button>
      </form>}
    </Modal>
  </div>;
}
