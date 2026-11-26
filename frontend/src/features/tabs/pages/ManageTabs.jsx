import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useEffect, useState } from 'react';
import { Button, Input, Modal, Table } from '../../../components/ui/index.jsx';
import { tabStore } from '../api/tabStore.js';
import usePolling from '../../../hooks/usePolling.js';
import ProductImage from '../components/ProductImage.jsx';

const initial = { title: '', description: '', category: 'tab', price: 0, demoVideoUrl: '', active: true };
export default function ManageTabs() {
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [form, setForm] = useState(null);
  const [file, setFile] = useState(null);
  const [image, setImage] = useState(null);
  const [imageError, setImageError] = useState('');
  const [formError, setFormError] = useState('');
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.preview); }, [image]);
  const chooseImage = event => {
    const selected = event.target.files?.[0];
    setImageError(''); setImage(null);
    if (!selected) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(selected.type) || selected.size > 5 * 1024 * 1024) {
      event.target.value = ''; setImageError('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.'); return;
    }
    setImage({ file: selected, preview: URL.createObjectURL(selected) });
  };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const fetchTabs = useCallback(async config => {
    try { const [p, o] = await Promise.all([tabStore.adminList(config), tabStore.adminOrders(config)]); if (!config.signal.aborted) { setProducts(p.data); setOrders(o.data); setError(''); } }
    catch (err) { if (!config.signal.aborted) setError(err.response?.data?.message || 'Không thể tải dữ liệu.'); }
    finally { if (!config.signal.aborted) setLoading(false); }
  }, []);
  const load = usePolling(fetchTabs, { interval: 15000 });
  const field = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const save = async event => {
    event.preventDefault();
    if (imageError || busy) return;
    if (!form._id && !image) { setImageError('Vui lòng thêm ảnh đại diện cho sản phẩm.'); return; }
    setBusy(true); setFormError('');
    try {
      const data = new FormData();
      for (const key of Object.keys(initial)) data.append(key, form[key]);
      if (file) data.append('tabFile', file);
      if (image) data.append('image', image.file);
      await tabStore.save(form._id, data); setForm(null); setImage(null); await load();
    } catch (err) { setFormError(err.response?.data?.message || 'Không thể lưu sản phẩm.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-8"><PageHeader title={<>Bán tab & bản nhạc</>} description={<>Khách mua bằng email, thanh toán QR và nhận tài liệu tự động.</>} actions={<><Button onClick={() => { setForm({ ...initial }); setFile(null); setImage(null); setImageError(''); setFormError(''); }}>Thêm sản phẩm</Button></>} />
    {error && <div role="alert" className="space-y-3"><p className="text-red-600">{error}</p><Button variant="secondary" onClick={load}>Tải lại danh sách</Button></div>}
    <Table loading={loading} data={products} columns={[
      { key: 'title', title: 'Tên sản phẩm', render: (value, row) => <div className="flex items-center gap-3 min-w-48"><ProductImage src={row.image} title={value} className="w-16 h-16 rounded shrink-0" /><span>{value}</span></div> }, { key: 'category', title: 'Loại', render: v => v === 'sheet' ? 'Bản nhạc' : 'Tab guitar' },
      { key: 'price', title: 'Giá', render: v => `${v.toLocaleString('vi-VN')}đ` }, { key: 'active', title: 'Hiển thị', render: v => v ? 'Đang bán' : 'Ẩn' },
      { key: '_id', title: '', render: (_, row) => <Button size="sm" variant="outline" onClick={() => { setForm({ ...row }); setFile(null); setImage(null); setImageError(''); setFormError(''); }}>Sửa</Button> },
    ]} />
    <div><h2 className="text-xl font-semibold mb-4">Đơn mua gần nhất (500 đơn)</h2><Table loading={loading} data={orders} columns={[
      { key: 'productTitle', title: 'Sản phẩm' }, { key: 'customerEmail', title: 'Email nhận tài liệu' },
      { key: 'kind', title: 'Loại đơn', render: value => value === 'cart' ? 'Khóa học & tab (tổng đơn)' : 'Tab / bản nhạc' },
      { key: 'reference', title: 'Mã đơn' }, { key: 'amount', title: 'Số tiền', render: v => `${v.toLocaleString('vi-VN')}đ` },
      { key: 'status', title: 'Thanh toán', render: v => v === 'paid' ? 'Đã xác nhận' : 'Chờ chuyển khoản' },
      { key: 'emailSentAt', title: 'Giao tài liệu', render: (v, row) => v ? 'Đã gửi email' : row.status === 'paid' ? `Chờ gửi (${row.emailAttempts} lần thử)` : '—' },
    ]} /></div>
    <Modal isOpen={!!form} busy={busy} onClose={() => { if (!busy) { setForm(null); setImage(null); } }} title={form?._id ? 'Sửa tab / bản nhạc' : 'Thêm tab / bản nhạc'} size="lg">
      {form && <form onSubmit={save}><fieldset disabled={busy} className="space-y-4">
        <Input label="Tên sản phẩm" required maxLength={200} value={form.title} onChange={e => field('title', e.target.value)} />
        <div className="space-y-3"><label htmlFor="tab-product-image" className="block text-sm font-medium">Ảnh đại diện tab / bản nhạc{!form._id && ' *'}</label><ProductImage src={image?.preview || form.image} title={form.title} loading="eager" className="aspect-[4/3] max-w-sm rounded-lg border border-border" /><input id="tab-product-image" name="image" aria-label="Ảnh sản phẩm" aria-invalid={!!imageError || undefined} aria-describedby="tab-image-help" type="file" accept="image/jpeg,image/png,image/webp" required={!form._id} onChange={chooseImage} className="block w-full max-w-full border rounded-lg p-2" /><p id="tab-image-help" className="text-xs text-slate-500">JPG, PNG hoặc WebP, tối đa 5 MB. Đây là ảnh giới thiệu hiển thị công khai; file tab bán cho khách được tải riêng bên dưới. Không chọn ảnh mới khi sửa sẽ giữ ảnh cũ.</p>{imageError && <p role="alert" className="text-sm text-red-600">{imageError}</p>}</div>
        <label className="block text-sm font-medium">Mô tả<textarea className="block border rounded-xl p-3 w-full mt-2" rows={3} maxLength={5000} value={form.description} onChange={e => field('description', e.target.value)} /></label>
        <div className="grid sm:grid-cols-2 gap-4"><label className="block text-sm font-medium">Loại<select className="block border rounded-xl p-3 w-full mt-2" value={form.category} onChange={e => field('category', e.target.value)}><option value="tab">Tab guitar</option><option value="sheet">Bản nhạc</option></select></label><Input label="Giá (VNĐ)" type="number" required min="0" step="1" value={form.price} onChange={e => field('price', e.target.value)} /></div>
        <label className="block text-sm font-medium">File tab / bản nhạc (tối đa 15 MB)<input className="block mt-2" type="file" accept=".pdf,.png,.jpg,.jpeg,.gp,.gp3,.gp4,.gp5,.gpx" required={!form._id} onChange={e => setFile(e.target.files?.[0] || null)} /></label>
        {form.tabFilename && <p className="text-sm text-gray-500">Đã có tài liệu. Chọn file mới nếu muốn thay thế; đơn cũ vẫn nhận file đã mua.</p>}
        <Input label="Link video đánh mẫu (HTTPS)" type="url" required value={form.demoVideoUrl} onChange={e => field('demoVideoUrl', e.target.value)} placeholder="https://..." />
        <p className="text-sm text-gray-500">Video phải mở được cho khách từ liên kết. File tab được lưu riêng, chỉ gửi liên kết tải sau khi thanh toán.</p>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={e => field('active', e.target.checked)} />Đang bán</label>
        {formError && <p role="alert" className="text-red-600">{formError}</p>}<Button type="submit" loading={busy}>Lưu sản phẩm</Button>
      </fieldset>
      </form>}
    </Modal>
  </div>;
}
