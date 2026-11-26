import api from '../../../lib/http.js';
export const classService = {
  getAll: (params, config) => api.get('/classes', { ...config, params }),
  getById: (id, config) => api.get(`/classes/${id}`, config),
  getMy: config => api.get('/classes/my', config),
  getTeaching: config => api.get('/classes/teaching', config),
  getByCourse: (courseId, config) => api.get(`/classes/by-course/${courseId}`, config),
  create: (data) => api.post('/classes', data),
  update: (id, data) => api.put(`/classes/${id}`, data),
  delete: (id) => api.delete(`/classes/${id}`),
  addStudent: (id, studentId) => api.post(`/classes/${id}/add-student`, { studentId }),
  removeStudent: (id, studentId) => api.delete(`/classes/${id}/remove-student`, { data: { studentId } }),
};
