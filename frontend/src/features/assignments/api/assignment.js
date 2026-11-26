import api from '../../../lib/http.js';
export const assignmentService = {
  getMy: config => api.get('/assignments/my', config),
  getByClass: (classId) => api.get(`/assignments/class/${classId}`),
  getById: (id, config) => api.get(`/assignments/${id}`, config),
  create: (data) => api.post('/assignments', data),
  update: (id, data) => api.put(`/assignments/${id}`, data),
  delete: (id) => api.delete(`/assignments/${id}`),
};
