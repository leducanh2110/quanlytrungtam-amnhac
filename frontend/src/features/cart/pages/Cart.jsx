import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingCart, Trash2 } from 'lucide-react';
import { useCart } from '../context.js';
import { useAuth } from '../../auth/context.js';
import { cartService } from '../api/cart.js';
import { courseService } from '../../courses/api/course.js';
import { Button, Card, Input } from '../../../components/ui/index.jsx';
import CouponForm from '../../payments/components/CouponForm.jsx';
import PaymentDetails from '../../payments/components/PaymentDetails.jsx';
import SEO from '../../../components/SEO.jsx';
import { tabStore, orderToken, purchaseDraft, finishPurchase } from '../../tabs/api/tabStore.js';
import { cartItemKey } from '../cartItems.js';
import useCartSelection from '../useCartSelection.js';
import usePaymentPolling from '../../payments/hooks/usePaymentPolling.js';
const money = value => `${Number(value).toLocaleString('vi-VN')}đ`;

export default function Cart() {
  const { items, selectFormat, removeFromCart, clearCart, storageError } = useCart();
  const { selectedItems, selectedKeys, setItemSelected, selectAll, selectNone, storageError: selectionError } = useCartSelection(items);
  const { isAuthenticated, isStudent, user, refreshLearningAccess } = useAuth();
  const navigate = useNavigate();
  const [courses, setCourses] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catalogErrors, setCatalogErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [quote, setQuote] = useState(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [order, setOrder] = useState(null);
  const [retry, setRetry] = useState(0);
  const [email, setEmail] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [name, setName] = useState('');
  const courseItems = selectedItems.filter(item => item.type !== 'tab');
  const hasCourses = !!courseItems.length;
  const hasTabs = selectedItems.some(item => item.type === 'tab');
  const cartHasCourses = items.some(item => item.type !== 'tab');
  const cartHasTabs = items.some(item => item.type === 'tab');
  const pending = order?.status === 'pending';
  const selectionLocked = busy || pending;
  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const selectedKey = selectedItems.map(item => `${cartItemKey(item)}:${item.format || ''}`).sort().join(',');
  const catalogError = (hasCourses && catalogErrors.courses) || (hasTabs && catalogErrors.tabs) || '';
  const catalogMessage = Object.values(catalogErrors).filter(Boolean).join(' ');
  const orderId = order?._id;
  const orderStatus = order?.status;
  const idsKey = items.map(item => `${cartItemKey(item)}:${item.format || ''}`).sort().join(',');
  useEffect(() => {
    let active = true;
    setLoading(true); setCatalogErrors({}); setError(''); setQuote(null); setCouponBusy(false);
    Promise.allSettled([cartHasCourses ? courseService.getAll() : Promise.resolve({ data: [] }), cartHasTabs ? tabStore.list() : Promise.resolve({ data: [] })])
      .then(([c, p]) => {
        if (!active) return;
        setCourses(c.status === 'fulfilled' ? c.value.data : []);
        setProducts(p.status === 'fulfilled' ? p.value.data : []);
        setCatalogErrors({ courses: c.status === 'rejected' ? c.reason.response?.data?.message || 'Không thể cập nhật giá khóa học.' : '',
          tabs: p.status === 'rejected' ? p.reason.response?.data?.message || 'Không thể cập nhật giá tab / bản nhạc.' : '' });
        setLoading(false);
      });
    return () => { active = false; };
  }, [idsKey, retry, cartHasCourses, cartHasTabs]);
  useEffect(() => { setQuote(null); setOrder(null); }, [user?.id]);
  const purchased = useCallback(data => {
    if (data.status === 'paid') for (const line of data.lineItems || []) {
      if (line.product) removeFromCart(String(line.product), 'tab');
      if (line.course) removeFromCart(String(line.course));
    }
  }, [removeFromCart]);
  const fetchOrder = useCallback(config => cartService.getOrder(orderId, config), [orderId]);
  const updateOrder = useCallback(data => {
    setOrder(data); purchased(data);
    if (data.status === 'paid' && orderStatus !== 'paid') refreshLearningAccess();
  }, [purchased, orderStatus, refreshLearningAccess]);
  const payment = usePaymentPolling(fetchOrder, { enabled: !!orderId, requestKey: orderId, onUpdate: updateOrder, watchDelivery: true });
  const current = items.map(item => ({ ...item, product: item.type === 'tab' ? products.find(product => product._id === item.productId) : courses.find(course => course._id === item.courseId) }));
  const selected = current.filter(item => selectedKeys.has(cartItemKey(item)));
  const total = selected.reduce((sum, item) => sum + (item.product?.price || 0), 0);
  const tabTotal = selected.filter(item => item.type === 'tab').reduce((sum, item) => sum + (item.product?.price || 0), 0);
  const invalid = selected.some(item => !item.product || (item.type !== 'tab' && (item.format !== 'self_paced' || !item.product.onlineFormats?.includes('self_paced'))));
  const changeSelection = action => { action(); setQuote(null); setCouponBusy(false); setError(''); };
  const pay = async event => {
    event.preventDefault();
    if (selectionLocked || !selectedItems.length) return;
    if (invalid || catalogError) return setError('Vui lòng kiểm tra các sản phẩm trong giỏ trước khi thanh toán.');
    if (hasCourses && !isAuthenticated) return navigate('/login', { state: { from: '/cart' } });
    if (hasCourses && !isStudent) return setError('Vui lòng đăng nhập bằng tài khoản học viên để mua khóa học.');
    if (!hasCourses && email.trim() !== confirmation.trim()) return setError('Hai địa chỉ email chưa khớp. Vui lòng kiểm tra trước khi thanh toán.');
    setBusy(true); setError('');
    try {
      if (!hasCourses) {
        const productIds = selectedItems.map(item => item.productId).sort();
        const key = `tab-cart-draft:${productIds.join(',')}:${email.trim()}`;
        const draft = purchaseDraft(key, orderToken);
        const { data } = await tabStore.buy({ productIds, email: email.trim(), name: name.trim() }, draft.token, draft.session);
        if (!finishPurchase(data, draft)) return;
        navigate(`/tabs/orders/${data._id}`); return;
      }
      const { data } = await cartService.checkout({ items: selectedItems.map(item => item.type === 'tab' ? { productId: item.productId } : { courseId: item.courseId, format: item.format }), ...(quote ? { couponCode: quote.code } : {}) });
      setOrder(data); purchased(data);
      refreshLearningAccess();
    } catch (err) { setError(err.response?.data?.message || 'Không thể tạo thanh toán.'); }
    finally { setBusy(false); }
  };
  return <div className="page-shell space-y-6">
    <SEO title="Giỏ hàng | DAT music center" path="/cart" />
    <div><p className="eyebrow">Sẵn sàng cho bước tiếp theo</p><h1 className="page-heading">Giỏ hàng</h1><p className="page-intro">Chọn từng sản phẩm hoặc nhiều mục để thanh toán chung một QR. Các mục chưa mua vẫn được giữ trong giỏ; mỗi đơn nhận một email tổng hợp.</p></div>
    <ol aria-label="Các bước mua hàng" className="grid grid-cols-3 border-y border-border text-xs sm:text-sm overflow-hidden">{['Chọn sản phẩm', 'Thanh toán QR', 'Nhận email'].map((step, index) => <li key={step} aria-current={(order?.status === 'paid' ? 2 : order ? 1 : 0) === index ? 'step' : undefined} className={`p-3 sm:p-4 text-center ${(order?.status === 'paid' ? 2 : order ? 1 : 0) === index ? 'bg-primary-light text-primary font-semibold' : 'text-slate-500'}`}>{step}</li>)}</ol>
    {storageError && <p role="alert" className="text-amber-700">{storageError}</p>}
    {selectionError && <p role="alert" className="text-amber-700">{selectionError}</p>}
    {(error || catalogMessage) && <div role="alert" className="space-y-2"><p className="text-red-600">{error || catalogMessage}</p>{catalogMessage && <><p className="text-sm text-gray-500">Bạn có thể bỏ chọn các mục chưa tải được để mua những sản phẩm còn lại.</p><Button variant="secondary" onClick={() => setRetry(value => value + 1)}>Tải lại giỏ hàng</Button></>}</div>}
    {order && <Card className="p-5 sm:p-8 space-y-4 max-w-xl mx-auto"><h2 className="text-xl font-semibold break-all">Đơn {order.reference}</h2>
      <ul className="text-sm space-y-2">{order.lineItems?.map((line, index) => <li key={index} className="flex justify-between gap-3"><span className="min-w-0 break-words">{line.title}</span><span className="shrink-0">{money(line.price)}</span></li>)}</ul>
      <PaymentDetails order={order} onRefresh={payment.refresh} checking={payment.checking} statusError={payment.error} checkedAt={payment.checkedAt} />{order.status === 'paid' && <Link className="block text-center text-primary underline" to="/activate">Nhập mã để kích hoạt khóa học</Link>}{order.status === 'cancelled' && <p className="text-sm text-slate-600">Các mục chưa mua vẫn ở trong giỏ. Nếu chưa chuyển tiền, bạn có thể chọn sản phẩm và tạo thanh toán mới bên dưới.</p>}</Card>}
    {!items.length ? !order && <Card className="p-8 sm:p-12 text-center space-y-4"><ShoppingCart className="w-12 h-12 text-gray-400 mx-auto" /><p>Giỏ hàng của bạn đang trống.</p><div className="flex flex-wrap justify-center gap-4"><Link to="/courses" className="text-primary underline">Khám phá khóa học</Link><Link to="/tabs" className="text-primary underline">Chọn tab & bản nhạc</Link></div></Card> : <div className="grid lg:grid-cols-3 gap-6 items-start">
      <div className="lg:col-span-2 space-y-4">
        <div role="group" aria-label="Lựa chọn thanh toán" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-white px-4 py-2">
          <label className="inline-flex items-center gap-3 min-h-11 cursor-pointer text-sm font-medium">
            <input type="checkbox" aria-label="Chọn tất cả sản phẩm" className="h-5 w-5 shrink-0 accent-primary" checked={allSelected} disabled={selectionLocked}
              ref={node => { if (node) node.indeterminate = selectedItems.length > 0 && !allSelected; }}
              onChange={event => changeSelection(event.target.checked ? selectAll : selectNone)} />Chọn tất cả
          </label>
          <span role="status" className="text-sm text-gray-500">Đã chọn {selectedItems.length}/{items.length} sản phẩm</span>
          <Button variant="ghost" size="sm" disabled={selectionLocked || !selectedItems.length} onClick={() => changeSelection(selectNone)}>Bỏ chọn tất cả</Button>
        </div>
        {current.map(item => <Card key={cartItemKey(item)} data-cart-item={cartItemKey(item)} className={`p-4 sm:p-5 flex flex-wrap items-start justify-between gap-3 ${selectedKeys.has(cartItemKey(item)) ? '!border-primary/40' : ''}`}>
        <div className="flex items-start gap-2 flex-1 min-w-0 basis-52">
          <label className="flex items-center justify-center min-h-11 min-w-11 -ml-2 -mt-2 cursor-pointer">
            <input type="checkbox" className="h-5 w-5 accent-primary" checked={selectedKeys.has(cartItemKey(item))} disabled={selectionLocked}
              onChange={event => changeSelection(() => setItemSelected(cartItemKey(item), event.target.checked))} />
            <span className="sr-only">Chọn {item.title}</span>
          </label>
          <div className="min-w-0 flex-1"><Link to={item.type === 'tab' ? '/tabs' : `/courses/${item.product?.slug || item.courseId}`} className="font-semibold text-primary break-words">{item.product?.title || item.title}</Link>
          {item.type === 'tab' ? <p className="mt-2 text-sm text-gray-600">Tab / bản nhạc · Gồm tài liệu và video đánh mẫu</p> : item.format === 'self_paced' ? <p className="mt-2 text-sm text-gray-600">Hình thức: Online qua video & tài liệu có sẵn</p> : <label className="block mt-3 text-sm text-amber-700">Giỏ cũ chưa có lựa chọn. Vui lòng chọn hình thức học:
            <select aria-label={`Hình thức học cho ${item.title}`} className="block border rounded-lg p-2 mt-2 max-w-full" value="" disabled={loading || selectionLocked || !item.product?.onlineFormats?.includes('self_paced')} onChange={event => selectFormat(item.courseId, event.target.value)}>
              <option value="">-- Chọn hình thức học --</option><option value="self_paced">Online qua video & tài liệu có sẵn</option>
            </select>
          </label>}
          <p className="mt-2">{loading ? 'Đang cập nhật giá...' : item.product ? money(item.product.price) : catalogErrors[item.type === 'tab' ? 'tabs' : 'courses'] ? 'Chưa thể cập nhật sản phẩm. Vui lòng tải lại.' : 'Sản phẩm không còn khả dụng. Vui lòng bỏ chọn hoặc xóa khỏi giỏ.'}</p>
          {!loading && item.type !== 'tab' && item.product && !item.product.onlineFormats?.includes('self_paced') && <p className="text-red-600 text-sm">Khóa học này không còn bán dạng video. Vui lòng bỏ khỏi giỏ.</p>}
        </div></div><Button variant="ghost" icon={Trash2} disabled={selectionLocked} onClick={() => removeFromCart(item.productId || item.courseId, item.type === 'tab' ? 'tab' : 'course')} aria-label={`Xóa ${item.title}`}>Xóa</Button>
      </Card>)}<div className="flex flex-wrap gap-4"><Link to="/courses" className="text-primary underline">← Chọn khóa học</Link><Link to="/tabs" className="text-primary underline">Chọn thêm tab & bản nhạc</Link><Button variant="ghost" size="sm" disabled={busy || order?.status === 'pending'} onClick={clearCart}>Xóa toàn bộ giỏ</Button></div></div>
      <Card className="p-5 sm:p-6 lg:sticky lg:top-24 min-w-0"><form className="space-y-5" onSubmit={pay}>
        <h2 className="text-xl font-semibold">Tổng thanh toán</h2>
        <p className="text-sm text-gray-500">{pending ? 'Đang thanh toán' : 'Thanh toán'} {selectedItems.length} sản phẩm đã chọn. Các mục còn lại được giữ trong giỏ.</p>
        {!pending && !loading && !invalid && !catalogError && hasCourses && <CouponForm key={selectedKey} items={courseItems.map(({ courseId }) => ({ courseId }))} onChange={setQuote} onBusyChange={setCouponBusy} disabled={busy} returnTo="/cart" />}
        {hasCourses && hasTabs && <p className="text-sm text-gray-500">Mã giảm giá chỉ áp dụng cho khóa học; tab / bản nhạc giữ nguyên giá.</p>}
        <div className="flex justify-between gap-3"><span>Tổng giá gốc</span><span>{loading ? '...' : money(pending ? order.originalAmount : total)}</span></div>
        <div className="flex justify-between text-green-700"><span>Giảm giá</span><span>−{money(pending ? order.discountAmount : quote?.discount || 0)}</span></div>
        <div className="flex justify-between gap-3 font-bold border-t border-border pt-4"><span>Thành tiền</span><span data-selected-total>{loading ? '...' : money(pending ? order.amount : quote ? quote.finalAmount + tabTotal : total)}</span></div>
        {!!selectedItems.length && !hasCourses && !pending && <div className="space-y-4 border-t border-border pt-4">
          <p className="text-sm text-gray-500">Mua tab không cần đăng nhập. Toàn bộ tài liệu và video được gửi trong một email.</p>
          <Input label="Tên của bạn (không bắt buộc)" maxLength={100} value={name} disabled={busy} onChange={event => setName(event.target.value)} />
          <Input label="Email nhận tài liệu" aria-label="Email nhận tài liệu" type="email" required maxLength={254} autoComplete="email" value={email} disabled={busy} onChange={event => setEmail(event.target.value)} />
          <Input label="Nhập lại email" aria-label="Nhập lại email" type="email" required maxLength={254} value={confirmation} disabled={busy} onChange={event => setConfirmation(event.target.value)} />
          <p className="text-xs text-gray-500">Kiểm tra kỹ email trước khi tạo đơn. Email nhận tài liệu được chốt cùng đơn hàng.</p>
        </div>}
        {hasCourses && isStudent && <p className="text-sm text-gray-500 break-words">{hasTabs ? 'Mã khóa học, tất cả tài liệu và video sẽ được gửi trong một email tới ' : 'Mã kích hoạt được gửi tới '}<strong className="break-all">{user?.email}</strong>.</p>}
        {!selectedItems.length && <p className="text-sm text-gray-500">Chọn ít nhất một sản phẩm để thanh toán. Bạn có thể mua từng mục hoặc chọn nhiều mục cùng lúc.</p>}
        {!loading && invalid && <p className="text-sm text-amber-800 bg-amber-50 rounded-xl p-3">Chọn hình thức học, bỏ chọn hoặc xóa sản phẩm không còn khả dụng trước khi tiếp tục.</p>}
        <Button type="submit" data-cart-pay className="w-full" loading={busy} disabled={loading || !selectedItems.length || invalid || !!catalogError || pending || couponBusy}>{hasCourses ? isAuthenticated ? 'Thanh toán' : 'Đăng nhập để thanh toán' : 'Thanh toán QR'}</Button>
      </form></Card>
    </div>}
  </div>;
}
