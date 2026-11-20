import api from '../../../lib/http.js';
export const orderService = {
  getMy: params => api.get('/orders/my', { params }),
};
