import api from '../../../lib/http.js';
export const cartService = {
  checkout: data => api.post('/cart/checkout', data),
  getOrder: (id, config) => api.get(`/cart/orders/${id}`, config),
};
