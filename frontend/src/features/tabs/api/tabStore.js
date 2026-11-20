import axios from 'axios';
import api from '../../../lib/http.js';
// Guest purchases never trigger the authenticated client's login redirect.
const guest = axios.create({ baseURL: '/api/tabs' });
const headers = token => ({ 'X-Order-Token': token });
export const tabStore = {
  list: () => guest.get('/products'),
  buy: (data, token) => {
    const session = localStorage.getItem('token');
    return guest.post('/orders', data, { headers: { ...headers(token), ...(session ? { Authorization: `Bearer ${session}` } : {}) } });
  },
  order: (id, token) => guest.get(`/orders/${id}`, { headers: headers(token) }),
  resend: (id, token) => guest.post(`/orders/${id}/resend`, {}, { headers: headers(token) }),
  adminList: () => api.get('/tabs/admin/products'),
  adminOrders: () => api.get('/tabs/admin/orders'),
  save: (id, data) => {
    const config = { headers: { 'Content-Type': 'multipart/form-data' } };
    return id ? api.put(`/tabs/admin/products/${id}`, data, config) : api.post('/tabs/admin/products', data, config);
  },
};
export const orderToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
export const readPurchases = () => {
  try { const value = JSON.parse(localStorage.getItem('tab-purchases') || '[]'); return Array.isArray(value) ? value : []; }
  catch { return []; }
};
export const savePurchase = (order, token) => {
  const items = readPurchases().filter(item => item.id !== order._id);
  localStorage.setItem('tab-purchases', JSON.stringify([{ id: order._id, title: order.productTitle, token }, ...items].slice(0, 30)));
};
