import api from '../../../lib/http.js';
export const materialService = {
  getAll: (params) => api.get('/materials', { params }),
  getByCourse: (courseId) => api.get(`/materials/course/${courseId}`),
  getById: (id, config) => api.get(`/materials/${id}`, config),
  preview: (id, config) => api.get(`/materials/${id}/preview`, { ...config, responseType: 'blob' }),
  upload: (formData) => api.post('/materials', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  update: (id, data) => api.put(`/materials/${id}`, data),
  replaceFile: (id, formData) => api.put(`/materials/${id}/replace-file`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  delete: (id) => api.delete(`/materials/${id}`),
  download: (id) => api.get(`/materials/${id}/download`, { responseType: 'blob' }),
};
