import api from '../../../lib/http.js';
export const couponService = {
  getAll: config => api.get('/coupons', config),
  create: data => api.post('/coupons', data),
  update: (id, data) => api.put(`/coupons/${id}`, data),
  delete: id => api.delete(`/coupons/${id}`),
  validate: data => api.post('/coupons/validate', data),
};
