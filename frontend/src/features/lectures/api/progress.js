import api from '../../../lib/http.js';
export const progressService = {
  getProgress: (id, config) => api.get(`/progress/${id}`, config),
  getAllProgress: config => api.get('/progress', config),
  markComplete: (id, lessonId) => api.post(`/progress/${id}/complete`, { lessonId }),
  markIncomplete: (id, lessonId) => api.post(`/progress/${id}/uncomplete`, { lessonId }),
};
