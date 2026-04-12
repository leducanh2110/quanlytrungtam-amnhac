import { useCart } from '../contexts/CartContext';
import { Button } from './ui';
import { X, Minus, Plus, ShoppingBag } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function CartModal() {
  const { cart, isCartOpen, setIsCartOpen, removeFromCart, updateQuantity, totalAmount } = useCart();
  const navigate = useNavigate();

  if (!isCartOpen) return null;

  const formatPrice = (p) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(p);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={() => setIsCartOpen(false)}
      />
      
      {/* Sidebar */}
      <div className="relative w-full max-w-sm h-full bg-white shadow-2xl flex flex-col animate-slideInRight">
        <div className="p-5 border-b flex items-center justify-between bg-gray-50">
           <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
             <ShoppingBag className="text-primary w-6 h-6" /> Giỏ Hàng
           </h2>
           <button onClick={() => setIsCartOpen(false)} className="p-2 text-gray-500 hover:bg-gray-200 rounded-full cursor-pointer">
             <X className="w-5 h-5" />
           </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
           {cart.length === 0 ? (
               <div className="text-center py-20 text-gray-400 flex flex-col items-center">
                  <ShoppingBag className="w-16 h-16 mb-4 text-gray-200" />
                  <p>Giỏ hàng của bạn đang trống.</p>
               </div>
           ) : (
               <div className="space-y-6">
                 {cart.map((item) => (
                    <div key={item.product} className="flex gap-4">
                       <div className="w-20 h-20 bg-gray-100 rounded-xl overflow-hidden shrink-0">
                          {item.image ? (
                             <img src={`http://localhost:5000${item.image}`} className="w-full h-full object-cover" />
                          ) : (
                             <div className="w-full h-full bg-gray-200" />
                          )}
                       </div>
                       <div className="flex-1">
                          <h3 className="text-sm font-semibold text-gray-900 line-clamp-2">{item.name}</h3>
                          <p className="text-primary font-bold mt-1 text-sm">{formatPrice(item.price)}</p>
                          <div className="flex items-center justify-between mt-2">
                             <div className="flex items-center gap-2 bg-gray-100 rounded-lg p-1">
                                <button onClick={() => updateQuantity(item.product, item.quantity - 1)} className="w-6 h-6 flex items-center justify-center bg-white rounded shadow-sm text-gray-600 hover:text-red-500"><Minus className="w-3 h-3" /></button>
                                <span className="text-sm font-medium w-4 text-center">{item.quantity}</span>
                                <button onClick={() => updateQuantity(item.product, item.quantity + 1)} className="w-6 h-6 flex items-center justify-center bg-white rounded shadow-sm text-gray-600 hover:text-green-500"><Plus className="w-3 h-3" /></button>
                             </div>
                             <button onClick={() => removeFromCart(item.product)} className="text-xs text-red-500 hover:underline">Xóa</button>
                          </div>
                       </div>
                    </div>
                 ))}
               </div>
           )}
        </div>

        {cart.length > 0 && (
            <div className="p-5 border-t bg-gray-50">
               <div className="flex items-center justify-between mb-4">
                  <span className="text-gray-500 font-medium">Tổng cộng</span>
                  <span className="text-2xl font-black text-red-600">{formatPrice(totalAmount)}</span>
               </div>
               <Button 
                 className="w-full h-12 text-lg shadow-xl shadow-blue-500/20"
                 onClick={() => {
                    setIsCartOpen(false);
                    navigate('/checkout');
                 }}
               >
                 Tiến hành Thanh toán
               </Button>
            </div>
        )}
      </div>
    </div>
  );
}
