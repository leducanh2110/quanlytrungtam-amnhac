import { useCallback, useEffect, useState } from 'react';
import { cartItemKey } from './cartItems.js';
import { useCart } from './context.js';
import { isCurrentCartSession, readCartSelection, writeCartSelection } from './cartStorage.js';

export default function useCartSelection(items) {
  const { session } = useCart();
  const availableKey = items.map(cartItemKey).sort().join(',');
  const [snapshot, setSnapshot] = useState(() => {
    const available = new Set(availableKey.split(','));
    return { availableKey, excluded: readCartSelection(session).filter(key => available.has(key)) };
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
      if (!active || !isCurrentCartSession(session)) return;
      const available = new Set(availableKey.split(','));
      try { writeCartSelection(excluded.filter(key => available.has(key)), session); setStorageError(''); }
      catch { setStorageError('Không thể lưu lựa chọn. Vui lòng kiểm tra lại các mục sau khi đăng nhập hoặc tải lại trang.'); }
    });
    return () => { active = false; };
  }, [availableKey, excluded, session]);
  useEffect(() => {
    const sync = event => {
      if (event.key === session?.selectionKey) setSnapshot(current => ({ ...current,
        excluded: readCartSelection(session).filter(key => current.availableKey.split(',').includes(key)) }));
    };
    window.addEventListener('storage', sync); return () => window.removeEventListener('storage', sync);
  }, [session]);
  const setItemSelected = useCallback((key, checked) => {
    setSnapshot(current => ({ ...current, excluded: checked ? current.excluded.filter(item => item !== key) : [...new Set([...current.excluded, key])] }));
  }, []);
  const selectedItems = items.filter(item => !excluded.includes(cartItemKey(item)));
  return { selectedItems, selectedKeys: new Set(selectedItems.map(cartItemKey)), setItemSelected,
    selectAll: () => setSnapshot(current => ({ ...current, excluded: [] })),
    selectNone: () => setSnapshot(current => ({ ...current, excluded: items.map(cartItemKey) })), storageError };
}
