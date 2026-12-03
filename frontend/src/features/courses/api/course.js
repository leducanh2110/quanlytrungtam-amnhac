import api from '../../../lib/http.js';
const courseRequest = (method, url, data, image) => {
  if (!image) return api[method](url, data);
  const form = new FormData();
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    form.append(key, value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  form.append('image', image);
  return api[method](url, form, { timeout: 0, headers: { 'Content-Type': 'multipart/form-data' } });
};

export const courseService = {
  options: config => api.get('/courses', { ...config, params: { view: 'options' } }),
  getAll: (params, config) => api.get('/courses', { ...config, params }),
  getAllForAdmin: (params, config) => api.get('/courses/manage', { ...config, params }),
  getById: (id, config) => api.get(`/courses/${id}`, config),
  create: (data, image) => courseRequest('post', '/courses', data, image),
  update: (id, data, image) => courseRequest('put', `/courses/${id}`, data, image),
  delete: (id) => api.delete(`/courses/${id}`),
};
