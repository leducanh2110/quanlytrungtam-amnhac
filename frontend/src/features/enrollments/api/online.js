import api from '../../../lib/http.js';
export const onlineService = {
  request: data => api.post('/online/enrollments', data),
  mine: config => api.get('/online/enrollments', config),
  checkout: (id, data = {}) => api.post(`/online/enrollments/${id}/checkout`, data),
  activate: code => api.post('/online/activate', { code }),
  resend: id => api.post(`/online/enrollments/${id}/resend`),
  content: (id, config) => api.get(`/online/enrollments/${id}/content`, config),
  adminContent: (id, config) => api.get(`/online/admin/courses/${id}`, config),
  adminOrders: config => api.get('/online/admin/orders', config),
  conversations: config => api.get('/online/conversations', config),
  conversation: (id, config) => api.get(`/online/conversations/${id}`, config),
  message: (id, text) => api.post(`/online/conversations/${id}/messages`, { text }),
  assign: (id, classId) => api.post(`/online/conversations/${id}/assign`, { classId }),
};
