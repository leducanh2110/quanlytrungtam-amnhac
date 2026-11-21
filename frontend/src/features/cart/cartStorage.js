import { apiSession, storedToken } from '../../lib/session.js';
import { cartItemKey, parseCart } from './cartItems.js';

const cartPrefix = 'guitar-center-cart';
const selectionPrefix = 'guitar-center-cart-unselected';
const store = session => session.owner === 'guest' ? sessionStorage : localStorage;

export function currentCartSession() {
  const { token, revision, invalid } = apiSession();
  if (invalid || token !== storedToken()) return null;
  let owner = 'guest';
  if (token) {
    let id;
    try { const user = JSON.parse(localStorage.getItem('user') || 'null'); id = user?.id || user?._id; } catch { return null; }
    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) return null;
    owner = `account:${id.toLowerCase()}`;
  }
  return { owner, token, revision, cartKey: `${cartPrefix}:${owner}`, selectionKey: `${selectionPrefix}:${owner}` };
}

export function isCurrentCartSession(session) {
  const current = currentCartSession();
  return !!session && !!current && current.owner === session.owner && current.token === session.token && current.revision === session.revision;
}

function purgeLegacyCart() {
  // The old shared keys have no owner. Never assign another person's basket to
  // whoever happens to open this browser after updating the application.
  try { localStorage.removeItem(cartPrefix); localStorage.removeItem(selectionPrefix); } catch { /* Storage may be disabled. */ }
}

export function readCart(session = currentCartSession(), fallback = []) {
  purgeLegacyCart();
  if (!isCurrentCartSession(session)) return [];
  try { return parseCart(store(session).getItem(session.cartKey)); } catch { return fallback; }
}

export function writeCart(items, session) {
  if (!isCurrentCartSession(session)) return false;
  store(session).setItem(session.cartKey, JSON.stringify(items));
  return true;
}

export function readCartSelection(session) {
  if (!isCurrentCartSession(session)) return [];
  try {
    const value = JSON.parse(store(session).getItem(session.selectionKey) || '[]');
    return Array.isArray(value) ? [...new Set(value.filter(key => typeof key === 'string' && /^(course|tab):[a-f0-9]{24}$/.test(key)))].slice(0, 30) : [];
  } catch { return []; }
}

export function writeCartSelection(excluded, session) {
  if (!isCurrentCartSession(session)) return false;
  store(session).setItem(session.selectionKey, JSON.stringify(excluded));
  return true;
}

function clearGuestCart() {
  try { sessionStorage.removeItem(`${cartPrefix}:guest`); sessionStorage.removeItem(`${selectionPrefix}:guest`); } catch { /* No shared fallback. */ }
}

export function clearCartSession(session = currentCartSession()) {
  purgeLegacyCart();
  // Do not erase another account's basket after a different tab changed auth.
  if (!isCurrentCartSession(session)) return;
  try { store(session).removeItem(session.cartKey); store(session).removeItem(session.selectionKey); } catch { /* Clear React state below even if storage is blocked. */ }
  clearGuestCart();
  window.dispatchEvent(new Event('cart:reset'));
}

export function prepareCartLogin() {
  const session = currentCartSession();
  if (session?.owner === 'guest') return { items: readCart(session), excluded: readCartSelection(session) };
  clearCartSession(session);
  return null;
}

export function completeCartLogin(guest) {
  const session = currentCartSession();
  if (guest && session && session.owner !== 'guest') {
    const items = parseCart(JSON.stringify([...readCart(session), ...guest.items]));
    const available = new Set(items.map(cartItemKey));
    const excluded = [...new Set([...readCartSelection(session), ...guest.excluded])].filter(key => available.has(key));
    try { writeCart(items, session); writeCartSelection(excluded, session); } catch { /* Authentication must not fail because browser storage is full. */ }
  }
  clearGuestCart();
}
