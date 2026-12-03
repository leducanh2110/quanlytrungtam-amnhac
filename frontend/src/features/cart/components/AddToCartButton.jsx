import { ShoppingCart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCart } from '../context.js';
import { Button } from '../../../components/ui/index.jsx';
export default function AddToCartButton({ course, className = '' }) {
  const { items, addToCart } = useCart();
  const added = items.some(item => item.courseId === course._id);
  if (!(course.onlineFormats || ['self_paced']).includes('self_paced')) return null;
  return <>
    {added ? <div className={`rounded-xl bg-blue-50 p-3 text-sm flex flex-wrap justify-between gap-2 ${className}`}><span className="text-slate-600">Đã trong giỏ</span><Link to="/cart" className="text-blue-700 font-semibold">Xem giỏ hàng</Link></div> :
    <Button type="button" variant="outline" icon={ShoppingCart} className={className} disabled={items.length >= 30}
      onClick={() => addToCart(course, 'self_paced')}>{items.length >= 30 ? 'Giỏ tối đa 30 sản phẩm' : 'Thêm vào giỏ hàng'}</Button>}
  </>;
}
