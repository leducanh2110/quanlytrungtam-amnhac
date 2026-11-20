import api from '../../../lib/http.js';
export const classService = {
  getAll: (params) => api.get('/classes', { params }),
  getById: (id) => api.get(`/classes/${id}`),
  getMy: () => api.get('/classes/my'),
  getTeaching: () => api.get('/classes/teaching'),
  getByCourse: (courseId) => api.get(`/classes/by-course/${courseId}`),
  create: (data) => api.post('/classes', data),
  update: (id, data) => api.put(`/classes/${id}`, data),
  delete: (id) => api.delete(`/classes/${id}`),
  addStudent: (id, studentId) => api.post(`/classes/${id}/add-student`, { studentId }),
  removeStudent: (id, studentId) => api.delete(`/classes/${id}/remove-student`, { data: { studentId } }),
};
