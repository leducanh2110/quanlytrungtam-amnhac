import api from '../../../lib/http.js';
export const learningPathService = {
  getAll: config => api.get('/learning-paths', config),
  getByCourse: (courseId, config) => api.get(`/learning-paths/course/${courseId}`, config),
  getById: (id, config) => api.get(`/learning-paths/${id}`, config),
  create: (data) => api.post('/learning-paths', data),
  update: (id, data) => api.put(`/learning-paths/${id}`, data),
  delete: (id) => api.delete(`/learning-paths/${id}`),
};
