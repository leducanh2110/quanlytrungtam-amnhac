import api from '../../../lib/http.js';
export const monthlyFeeService = {
  list: (params, config) => api.get('/monthly-fees', { ...config, params }),
  mine: (params, config) => api.get('/monthly-fees/mine', { ...config, params }),
  create: data => api.post('/monthly-fees', data),
  checkout: id => api.post(`/monthly-fees/${id}/checkout`),
  payment: (id, config) => api.get(`/monthly-fees/${id}/checkout`, config),
  one: (id, config) => api.get(`/monthly-fees/${id}`, config),
};
