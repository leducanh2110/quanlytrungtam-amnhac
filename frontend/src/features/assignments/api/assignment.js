import api from '../../../lib/http.js';
export const assignmentService = {
  getMy: () => api.get('/assignments/my'),
  getByClass: (classId) => api.get(`/assignments/class/${classId}`),
  getById: (id) => api.get(`/assignments/${id}`),
  create: (data) => api.post('/assignments', data),
  update: (id, data) => api.put(`/assignments/${id}`, data),
  delete: (id) => api.delete(`/assignments/${id}`),
};
