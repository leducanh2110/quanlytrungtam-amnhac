import api from '../../../lib/http.js';
export const enrollmentService = {
  getAll: () => api.get('/enrollments/admin/list'),
  getMy: () => api.get('/enrollments/my'),
  request: (data) => api.post('/enrollments/request', data),
  approve: (id) => api.patch(`/enrollments/${id}/approve`),
  reject: (id, data) => api.patch(`/enrollments/${id}/reject`, data),
};
