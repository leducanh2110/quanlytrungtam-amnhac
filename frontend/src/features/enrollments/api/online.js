import api from '../../../lib/http.js';
export const onlineService = {
  request: data => api.post('/online/enrollments', data),
  mine: () => api.get('/online/enrollments'),
  checkout: (id, data = {}) => api.post(`/online/enrollments/${id}/checkout`, data),
  activate: code => api.post('/online/activate', { code }),
  resend: id => api.post(`/online/enrollments/${id}/resend`),
  content: id => api.get(`/online/enrollments/${id}/content`),
  adminContent: id => api.get(`/online/admin/courses/${id}`),
  adminOrders: () => api.get('/online/admin/orders'),
  conversations: () => api.get('/online/conversations'),
  conversation: id => api.get(`/online/conversations/${id}`),
  message: (id, text) => api.post(`/online/conversations/${id}/messages`, { text }),
  assign: (id, classId) => api.post(`/online/conversations/${id}/assign`, { classId }),
};
