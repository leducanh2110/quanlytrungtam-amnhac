import api from '../../../lib/http.js';
export const learningPathService = {
  getAll: () => api.get('/learning-paths'),
  getByCourse: (courseId) => api.get(`/learning-paths/course/${courseId}`),
  getById: (id) => api.get(`/learning-paths/${id}`),
  create: (data) => api.post('/learning-paths', data),
  update: (id, data) => api.put(`/learning-paths/${id}`, data),
  delete: (id) => api.delete(`/learning-paths/${id}`),
};
