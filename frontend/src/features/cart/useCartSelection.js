import { useCallback, useEffect, useState } from 'react';
import { cartItemKey } from './cartItems.js';

const storageKey = 'guitar-center-cart-unselected';
const parse = value => {
  try {
    const data = JSON.parse(value || '[]');
    return Array.isArray(data) ? [...new Set(data.filter(key => typeof key === 'string' && /^(course|tab):[a-f0-9]{24}$/.test(key)))].slice(0, 30) : [];
  } catch { return []; }
};

export default function useCartSelection(items) {
  const availableKey = items.map(cartItemKey).sort().join(',');
  const [snapshot, setSnapshot] = useState(() => {
    const available = new Set(availableKey.split(','));
    try { return { availableKey, excluded: parse(localStorage.getItem(storageKey)).filter(key => available.has(key)) }; }
    catch { return { availableKey, excluded: [] }; }
  });
  const [storageError, setStorageError] = useState('');
  if (snapshot.availableKey !== availableKey) {
    const available = new Set(availableKey.split(','));
    // Removed products must not keep an old exclusion if added again later.
    setSnapshot({ availableKey, excluded: snapshot.excluded.filter(key => available.has(key)) });
  }
  const excluded = snapshot.excluded;
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const available = new Set(availableKey.split(','));
      try { localStorage.setItem(storageKey, JSON.stringify(excluded.filter(key => available.has(key)))); setStorageError(''); }
      catch { setStorageError('Không thể lưu lựa chọn. Vui lòng kiểm tra lại các mục sau khi đăng nhập hoặc tải lại trang.'); }
    });
    return () => { active = false; };
  }, [availableKey, excluded]);
  useEffect(() => {
    const sync = event => {
      if (event.key === storageKey) setSnapshot(current => ({ ...current,
        excluded: parse(event.newValue).filter(key => current.availableKey.split(',').includes(key)) }));
    };
    window.addEventListener('storage', sync); return () => window.removeEventListener('storage', sync);
  }, []);
  const setItemSelected = useCallback((key, checked) => {
    setSnapshot(current => ({ ...current, excluded: checked ? current.excluded.filter(item => item !== key) : [...new Set([...current.excluded, key])] }));
  }, []);
  const selectedItems = items.filter(item => !excluded.includes(cartItemKey(item)));
  return { selectedItems, selectedKeys: new Set(selectedItems.map(cartItemKey)), setItemSelected,
    selectAll: () => setSnapshot(current => ({ ...current, excluded: [] })),
    selectNone: () => setSnapshot(current => ({ ...current, excluded: items.map(cartItemKey) })), storageError };
}
