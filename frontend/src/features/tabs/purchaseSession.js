import { apiSession, requireCurrentSession } from '../../lib/session.js';

const privateKey = key => key === 'tab-purchases' || key === 'tab-purchase-owner'
  || key.startsWith('tab-draft:') || key.startsWith('tab-cart-draft:');
function clearStorage(storage) {
  const keys = Array.from({ length: storage.length || 0 }, (_, index) => storage.key(index));
  for (const key of keys) if (key && privateKey(key)) storage.removeItem(key);
  storage.removeItem('tab-purchases'); storage.removeItem('tab-purchase-owner');
}
export function clearPurchaseSession() {
  try { clearStorage(sessionStorage); } catch { /* Storage can be disabled. */ }
  try { clearStorage(localStorage); } catch { /* Never fall back to shared storage. */ }
}
export function syncPurchaseSession() {
  // Old shared-browser entries have no trustworthy owner. Do not migrate them
  // into the current account/guest session; existing orders and emails remain.
  try { clearStorage(localStorage); } catch { /* No persistent private cache. */ }
  try {
    if (!requireCurrentSession()) { clearStorage(sessionStorage); return false; }
    const { token } = apiSession();
    let id;
    try { id = JSON.parse(localStorage.getItem('user') || 'null')?.id; } catch { /* No cached account. */ }
    const owner = token ? `account:${id || 'unknown'}` : 'guest';
    if (sessionStorage.getItem('tab-purchase-owner') !== owner) {
      clearStorage(sessionStorage); sessionStorage.setItem('tab-purchase-owner', owner);
    }
    return true;
  } catch { return false; }
}
export function currentPurchaseSession(session) {
  if (!session || !requireCurrentSession()) return false;
  const current = apiSession();
  return !current.invalid && current.token === session.token && current.revision === session.revision;
}
export function readPurchases() {
  if (!syncPurchaseSession() || apiSession().token) return [];
  try {
    const value = JSON.parse(sessionStorage.getItem('tab-purchases') || '[]');
    return Array.isArray(value) ? value.filter(item => /^[a-f0-9]{24}$/i.test(item?.id) && /^[a-f0-9]{64}$/.test(item?.token)).slice(0, 30) : [];
  } catch { return []; }
}
export function savePurchase(order, token, session = apiSession()) {
  if (!currentPurchaseSession(session) || !syncPurchaseSession()) return false;
  // Signed-in buyers recover orders through server-side account ownership.
  if (session.token) return true;
  const items = readPurchases().filter(item => item.id !== order._id);
  sessionStorage.setItem('tab-purchases', JSON.stringify([{ id: order._id, token }, ...items].slice(0, 30)));
  return true;
}
export function purchaseDraft(key, createToken) {
  if (!syncPurchaseSession()) throw new Error('Không thể lưu phiên thanh toán. Vui lòng cho phép lưu trữ trên trình duyệt.');
  const token = sessionStorage.getItem(key) || createToken();
  sessionStorage.setItem(key, token);
  return { key, token, session: apiSession() };
}
export function finishPurchase(order, draft) {
  if (!savePurchase(order, draft.token, draft.session)) return false;
  sessionStorage.removeItem(draft.key); return true;
}
