import api from '../../../lib/http.js';
export const progressService = {
  getProgress: id => api.get(`/progress/${id}`),
  getAllProgress: () => api.get('/progress'),
  markComplete: (id, lessonId) => api.post(`/progress/${id}/complete`, { lessonId }),
  markIncomplete: (id, lessonId) => api.post(`/progress/${id}/uncomplete`, { lessonId }),
};
