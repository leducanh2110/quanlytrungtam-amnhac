import axios from 'axios';
import api from '../../../lib/http.js';
import { apiSession } from '../../../lib/session.js';
import { currentPurchaseSession } from '../purchaseSession.js';
// Guest purchases never trigger the authenticated client's login redirect.
const guest = axios.create({ baseURL: '/api/tabs' });
const headers = (token, session) => ({ ...(token ? { 'X-Order-Token': token } : {}),
  ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}) });
async function privateRequest(action, session = apiSession()) {
  const check = () => { if (!currentPurchaseSession(session)) throw new axios.CanceledError('Phiên mua hàng đã thay đổi.'); };
  check();
  try { const response = await action(session); check(); return response; }
  catch (error) { check(); throw error; }
}
export const tabStore = {
  list: () => guest.get('/products'),
  buy: (data, token, session) => privateRequest(owner => guest.post('/orders', data, { headers: headers(token, owner) }), session),
  order: (id, token) => privateRequest(owner => guest.get(`/orders/${id}`, { headers: headers(token, owner) })),
  resend: (id, token) => privateRequest(owner => guest.post(`/orders/${id}/resend`, {}, { headers: headers(token, owner) })),
  renew: (id, token) => privateRequest(owner => axios.post(`/api/checkouts/${id}/renew`, {}, { headers: headers(token, owner) })),
  adminList: () => api.get('/tabs/admin/products'),
  adminOrders: () => api.get('/tabs/admin/orders'),
  save: (id, data) => {
    const config = { headers: { 'Content-Type': 'multipart/form-data' } };
    return id ? api.put(`/tabs/admin/products/${id}`, data, config) : api.post('/tabs/admin/products', data, config);
  },
};
export const orderToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
export { readPurchases, savePurchase, purchaseDraft, finishPurchase } from '../purchaseSession.js';
