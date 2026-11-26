import api from '../../../lib/http.js';
export const userService = {
  options: (role, config) => api.get('/users', { ...config, params: { role, view: 'options' } }),
  customers: config => api.get('/users', { ...config, params: { customers: true, view: 'options' } }),
  getAll: (params, config) => api.get('/users', { ...config, params }),
  getTeachersPublic: config => api.get('/users/teachers/public', config),
  getTeachersAdmin: config => api.get('/users/teachers/admin', config),
  getById: (id, config) => api.get(`/users/${id}`, config),
  create: (data) => api.post('/users', data),
  update: (id, data) => api.put(`/users/${id}`, data),
  delete: (id) => api.delete(`/users/${id}`),
};
