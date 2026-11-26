import api from '../../../lib/http.js';
export const materialService = {
  getAll: (params, config) => api.get('/materials', { ...config, params }),
  getByCourse: (courseId, config) => api.get(`/materials/course/${courseId}`, config),
  getById: (id, config) => api.get(`/materials/${id}`, config),
  preview: (id, config) => api.get(`/materials/${id}/preview`, { timeout: 0, ...config, responseType: 'blob' }),
  upload: (formData) => api.post('/materials', formData, { timeout: 0, headers: { 'Content-Type': 'multipart/form-data' } }),
  update: (id, data) => api.put(`/materials/${id}`, data),
  replaceFile: (id, formData) => api.put(`/materials/${id}/replace-file`, formData, { timeout: 0, headers: { 'Content-Type': 'multipart/form-data' } }),
  delete: (id) => api.delete(`/materials/${id}`),
  download: (id, config) => api.get(`/materials/${id}/download`, { timeout: 0, ...config, responseType: 'blob' }),
};
