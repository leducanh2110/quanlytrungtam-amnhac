import api from '../../../lib/http.js';
export const enrollmentService = {
  getAll: config => api.get('/enrollments/admin/list', config),
  getMy: config => api.get('/enrollments/my', config),
  request: (data) => api.post('/enrollments/request', data),
  approve: (id) => api.patch(`/enrollments/${id}/approve`),
  reject: (id, data) => api.patch(`/enrollments/${id}/reject`, data),
};
