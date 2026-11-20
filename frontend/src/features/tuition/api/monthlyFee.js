import api from '../../../lib/http.js';
export const monthlyFeeService = {
  list: params => api.get('/monthly-fees', { params }),
  mine: params => api.get('/monthly-fees/mine', { params }),
  create: data => api.post('/monthly-fees', data),
  checkout: id => api.post(`/monthly-fees/${id}/checkout`),
  payment: id => api.get(`/monthly-fees/${id}/checkout`),
  one: id => api.get(`/monthly-fees/${id}`),
};
