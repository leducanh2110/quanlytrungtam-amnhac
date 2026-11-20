import { useCallback, useEffect, useState } from 'react';
import { CartContext } from './context.js';
import { parseCart } from './cartItems.js';

const storageKey = 'guitar-center-cart';
const readCart = () => { try { return parseCart(localStorage.getItem(storageKey)); } catch { return []; } };

export function CartProvider({ children }) {
  const [items, setItems] = useState(readCart);
  const [storageError, setStorageError] = useState('');
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try { localStorage.setItem(storageKey, JSON.stringify(items)); setStorageError(''); }
      catch { setStorageError('Trình duyệt không cho lưu giỏ hàng. Giỏ hiện chỉ được giữ trong phiên này.'); }
    });
    return () => { active = false; };
  }, [items]);
  useEffect(() => {
    const sync = event => { if (event.key === storageKey) setItems(parseCart(event.newValue)); };
    window.addEventListener('storage', sync); return () => window.removeEventListener('storage', sync);
  }, []);
  const addTabToCart = useCallback(product => {
    const id = String(product._id).toLowerCase();
    if (!/^[a-f0-9]{24}$/.test(id)) return;
    setItems(current => current.some(item => item.type === 'tab' && item.productId === id) || current.length >= 30 ? current
      : [...current, { type: 'tab', productId: id, title: product.title, price: product.price || 0, quantity: 1 }]);
  }, []);
  const addToCart = useCallback((course, format) => {
    if (format !== 'self_paced' || !(course.onlineFormats || ['self_paced']).includes(format)) return;
    setItems(current => {
    const id = String(course.courseId || course._id).toLowerCase();
    if (current.some(item => item.courseId === id) || current.length >= 30) return current;
    return [...current, { courseId: id, title: course.title, price: course.price || 0, quantity: 1, format }];
    });
  }, []);
  const selectFormat = useCallback((id, format) => {
    if (format !== 'self_paced') return;
    setItems(current => current.map(item => item.courseId === id ? { ...item, format } : item));
  }, []);
  const removeFromCart = useCallback((id, type = 'course') => setItems(current => current.filter(item => type === 'tab' ? item.productId !== id : item.courseId !== id)), []);
  const clearCart = useCallback(() => setItems([]), []);
  const getTotal = () => items.reduce((sum, item) => sum + item.price, 0);
  return <CartContext.Provider value={{ items, addToCart, addTabToCart, selectFormat, removeFromCart, clearCart, getTotal, storageError }}>{children}</CartContext.Provider>;
}
