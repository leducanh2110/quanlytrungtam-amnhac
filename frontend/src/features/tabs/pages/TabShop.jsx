import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Input, Modal } from '../../../components/ui/index.jsx';
import { tabStore, orderToken, purchaseDraft, finishPurchase } from '../api/tabStore.js';
import { FileMusic, Mail, QrCode, Search, ShoppingCart, X } from 'lucide-react';
import SEO from '../../../components/SEO.jsx';
import { useCart } from '../../cart/context.js';
import useRemoteData from '../../../hooks/useRemoteData.js';
import ProductImage from '../components/ProductImage.jsx';

export default function TabShop() {
  const navigate = useNavigate();
  const { items, addTabToCart } = useCart();
  const [revision, setRevision] = useState(0);
  const result = useRemoteData(String(revision), tabStore.list);
  const products = result.data || [], { loading } = result;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const filteredProducts = useMemo(() => {
    const normalize = value => String(value || '').toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim();
    const query = normalize(search);
    return products.filter(product => (category === 'all' || product.category === category)
      && (!query || normalize(`${product.title} ${product.description} ${product.category}`).includes(query)));
  }, [products, search, category]);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [email, setEmail] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const buy = async event => {
    event.preventDefault(); setError('');
    if (email.trim() !== confirmation.trim()) return setError('Hai địa chỉ email chưa khớp. Vui lòng kiểm tra trước khi thanh toán.');
    setBusy(true);
    try {
      const key = `tab-draft:${selected._id}:${email.trim()}`;
      const pending = purchaseDraft(key, orderToken);
      const { data } = await tabStore.buy({ productId: selected._id, email: email.trim(), name }, pending.token, pending.session);
      if (!finishPurchase(data, pending)) return;
      navigate(`/tabs/orders/${data._id}`);
    } catch (err) { setError(err.response?.data?.message || 'Không thể tạo đơn. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  return <div className="page-shell space-y-8">
    <SEO path="/tabs" />
    <div className="max-w-2xl"><p className="eyebrow">TAB GUITAR & BẢN NHẠC</p><h1 className="editorial-heading text-4xl sm:text-5xl">Chọn bản nhạc bạn muốn chơi</h1><p className="text-gray-500 mt-4">Thêm nhiều tab / bản nhạc vào giỏ hoặc mua ngay không cần tài khoản. Thanh toán một QR và nhận đủ tài liệu, video đánh mẫu trong một email.</p></div>
    <div className="grid sm:grid-cols-3 gap-5 py-5 border-y border-border">{[[FileMusic, 'Chọn tab hoặc bản nhạc'], [QrCode, 'Thanh toán QR tự xác nhận'], [Mail, 'Nhận tài liệu & video qua email']].map(entry => { const [Icon, text] = entry; return <div key={text} className="flex gap-3 items-center"><Icon className="w-5 h-5 text-primary shrink-0" /><span className="text-sm">{text}</span></div>; })}</div>
    {!result.error && !loading && products.length > 0 && <section aria-label="Tìm kiếm tab và bản nhạc" className="space-y-4">
      <div className="grid sm:grid-cols-[minmax(0,1fr)_220px] gap-3 items-end">
        <Input aria-label="Tìm theo tên bài hát hoặc mô tả" placeholder="Tìm tên bài hát, tab, bản nhạc..." icon={Search} value={search} onChange={event => setSearch(event.target.value)} />
        <label className="block text-sm font-medium text-gray-700">Loại tài liệu
          <select aria-label="Lọc theo loại tài liệu" className="mt-1.5 block w-full rounded-lg border border-gray-200 bg-white px-3 py-3 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary/30" value={category} onChange={event => setCategory(event.target.value)}>
            <option value="all">Tất cả</option><option value="tab">Tab guitar</option><option value="sheet">Bản nhạc</option>
          </select>
        </label>
      </div>
      {(search || category !== 'all') && <div className="flex items-center justify-between gap-3 text-sm text-gray-500"><span>{filteredProducts.length} kết quả</span><button type="button" className="inline-flex items-center gap-1 text-primary hover:underline" onClick={() => { setSearch(''); setCategory('all'); }}>Xóa bộ lọc <X className="w-4 h-4" /></button></div>}
    </section>}
    {error && !selected && <p role="alert" className="text-red-600">{error}</p>}
    {result.error ? <Card className="p-6 space-y-4"><p role="alert" className="text-red-700">{result.error}</p><Button variant="secondary" onClick={() => setRevision(value => value + 1)}>Tải lại tab & bản nhạc</Button></Card> : loading ? <p role="status" aria-busy="true">Đang tải tab & bản nhạc...</p> : !products.length ? <Card className="p-10 text-center text-gray-500">Các tab và bản nhạc đang được cập nhật. Vui lòng quay lại sau.</Card> : !filteredProducts.length ? <Card className="p-10 text-center text-gray-500">Không tìm thấy tab hoặc bản nhạc phù hợp. Thử đổi từ khóa hoặc bộ lọc.</Card> : <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">{filteredProducts.map(product => <Card hover key={product._id} data-tab-product={product._id} className="overflow-hidden flex flex-col">
      <ProductImage src={product.image} title={product.title} className="aspect-[4/3] border-b border-border" />
      <div className="p-5 sm:p-6 space-y-4 flex flex-col flex-1">
      <div className="text-[11px] uppercase tracking-widest text-primary">{product.category === 'sheet' ? 'Bản nhạc' : 'Tab guitar'}</div><h2 className="text-xl font-semibold break-words [overflow-wrap:anywhere]">{product.title}</h2><p className="text-gray-500 text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere] flex-1">{product.description}</p><p className="text-2xl font-semibold tracking-tight">{product.price.toLocaleString('vi-VN')}đ</p><p className="text-xs text-gray-500">Bao gồm file tài liệu và video đánh mẫu</p>
      {items.some(item => item.productId === product._id) ? <Link to="/cart" className="rounded-lg border border-border px-4 py-3 text-sm text-center font-medium text-primary">Đã trong giỏ · Xem giỏ hàng</Link>
        : <Button variant="secondary" icon={ShoppingCart} disabled={items.length >= 30} onClick={() => addTabToCart(product)}>{items.length >= 30 ? 'Giỏ tối đa 30 sản phẩm' : 'Thêm vào giỏ hàng'}</Button>}
      <Button onClick={() => { setSelected(product); setError(''); }}>Mua ngay bằng QR</Button>
      </div>
    </Card>)}</div>}
    <Modal isOpen={!!selected} busy={busy} onClose={() => !busy && setSelected(null)} title="Nhận tab & video qua email">
      {selected && <form className="space-y-4" onSubmit={buy}><p className="font-semibold break-words">{selected.title} · {selected.price.toLocaleString('vi-VN')}đ</p><Input label="Tên của bạn (không bắt buộc)" maxLength={100} value={name} disabled={busy} autoComplete="name" onChange={e => setName(e.target.value)} /><Input label="Email nhận tài liệu" aria-label="Email nhận tài liệu" type="email" required maxLength={254} value={email} disabled={busy} autoComplete="email" onChange={e => setEmail(e.target.value)} /><Input label="Nhập lại email" aria-label="Nhập lại email" type="email" required maxLength={254} value={confirmation} disabled={busy} onChange={e => setConfirmation(e.target.value)} /><p className="text-sm text-gray-500">Kiểm tra kỹ email. Sau khi tạo đơn, tài liệu sẽ được gửi đến địa chỉ này và không thể tự đổi người nhận.</p>{error && <p role="alert" className="text-red-600">{error}</p>}<div className="flex flex-col sm:flex-row gap-3"><Button type="submit" loading={busy}>Tiếp tục thanh toán QR</Button><Button variant="secondary" disabled={busy} onClick={() => setSelected(null)}>Quay lại</Button></div></form>}
    </Modal>
  </div>;
}
