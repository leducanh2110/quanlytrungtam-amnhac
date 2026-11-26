import api from '../../../lib/http.js';
export const orderService = {
  getMy: (params, config) => api.get('/orders/my', { ...config, params }),
};
