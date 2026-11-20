import api from '../../../lib/http.js';
const courseRequest = (method, url, data, image) => {
  if (!image) return api[method](url, data);
  const form = new FormData();
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    form.append(key, value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  form.append('image', image);
  return api[method](url, form, { headers: { 'Content-Type': 'multipart/form-data' } });
};

export const courseService = {
  getAll: (params) => api.get('/courses', { params }),
  getById: (id) => api.get(`/courses/${id}`),
  create: (data, image) => courseRequest('post', '/courses', data, image),
  update: (id, data, image) => courseRequest('put', `/courses/${id}`, data, image),
  delete: (id) => api.delete(`/courses/${id}`),
};
