import { useCallback, useEffect, useState } from 'react';
import { CartContext } from './context.js';
import { useAuth } from '../auth/context.js';
import { apiSession } from '../../lib/session.js';
import { currentCartSession, isCurrentCartSession, readCart, writeCart } from './cartStorage.js';

export function CartProvider({ children }) {
  const { user } = useAuth();
  const session = currentCartSession();
  return <SessionCartProvider key={`${user?.id || 'guest'}:${apiSession().revision}`} initialSession={session}>{children}</SessionCartProvider>;
}

function SessionCartProvider({ children, initialSession }) {
  const [session] = useState(initialSession);
  const [items, setItems] = useState(() => readCart(session));
  const [storageError, setStorageError] = useState('');
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active || !isCurrentCartSession(session)) return;
      try { writeCart(items, session); setStorageError(''); }
      catch { setStorageError('Trình duyệt không cho lưu giỏ hàng. Giỏ hiện chỉ được giữ trong phiên này.'); }
    });
    return () => { active = false; };
  }, [items, session]);
  useEffect(() => {
    const sync = event => {
      if (event.type === 'cart:reset' || event.type === 'focus' || event.key === null || ['token', 'user', session?.cartKey].includes(event.key)) {
        setItems(current => readCart(session, current));
      }
    };
    window.addEventListener('storage', sync); window.addEventListener('cart:reset', sync); window.addEventListener('focus', sync);
    return () => { window.removeEventListener('storage', sync); window.removeEventListener('cart:reset', sync); window.removeEventListener('focus', sync); };
  }, [session]);
  const addTabToCart = useCallback(product => {
    const id = String(product._id).toLowerCase();
    if (!/^[a-f0-9]{24}$/.test(id)) return;
    setItems(current => !isCurrentCartSession(session) || current.some(item => item.type === 'tab' && item.productId === id) || current.length >= 30 ? current
      : [...current, { type: 'tab', productId: id, title: product.title, price: product.price || 0, quantity: 1 }]);
  }, [session]);
  const addToCart = useCallback((course, format) => {
    if (format !== 'self_paced' || !(course.onlineFormats || ['self_paced']).includes(format)) return;
    setItems(current => {
      if (!isCurrentCartSession(session)) return current;
      const id = String(course.courseId || course._id).toLowerCase();
      if (current.some(item => item.courseId === id) || current.length >= 30) return current;
      return [...current, { courseId: id, title: course.title, price: course.price || 0, quantity: 1, format }];
    });
  }, [session]);
  const selectFormat = useCallback((id, format) => {
    if (format !== 'self_paced') return;
    setItems(current => isCurrentCartSession(session) ? current.map(item => item.courseId === id ? { ...item, format } : item) : current);
  }, [session]);
  const removeFromCart = useCallback((id, type = 'course') => setItems(current => isCurrentCartSession(session) ? current.filter(item => type === 'tab' ? item.productId !== id : item.courseId !== id) : current), [session]);
  const clearCart = useCallback(() => { if (isCurrentCartSession(session)) setItems([]); }, [session]);
  const getTotal = () => isCurrentCartSession(session) ? items.reduce((sum, item) => sum + item.price, 0) : 0;
  return <CartContext.Provider value={{ items: isCurrentCartSession(session) ? items : [], session, addToCart, addTabToCart, selectFormat, removeFromCart, clearCart, getTotal, storageError }}>{children}</CartContext.Provider>;
}
