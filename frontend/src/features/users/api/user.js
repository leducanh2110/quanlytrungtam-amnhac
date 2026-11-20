import api from '../../../lib/http.js';
export const userService = {
  getAll: (params) => api.get('/users', { params }),
  getTeachersPublic: () => api.get('/users/teachers/public'),
  getTeachersAdmin: () => api.get('/users/teachers/admin'),
  getById: (id) => api.get(`/users/${id}`),
  create: (data) => api.post('/users', data),
  update: (id, data) => api.put(`/users/${id}`, data),
  delete: (id) => api.delete(`/users/${id}`),
};
