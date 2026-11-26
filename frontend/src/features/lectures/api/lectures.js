import api from '../../../lib/http.js';
const admin = id => `/lectures/admin/courses/${id}`;
export const lectureService = {
  mine: config => api.get('/lectures/mine', config),
  content: (id, config) => api.get(`/lectures/courses/${id}`, config),
  adminContent: (id, config) => api.get(admin(id), config),
  trial: (id, config) => api.get(`/lectures/courses/${id}/trial`, config),
  adminTrial: (id, config) => api.get(`${admin(id)}/trial`, config),
  saveTrial: (id, data, config) => api.put(`${admin(id)}/trial`, data, { timeout: 0, ...config, headers: { 'Content-Type': 'multipart/form-data' } }),
  deleteTrial: id => api.delete(`${admin(id)}/trial`),
  addChapter: (id, title) => api.post(`${admin(id)}/chapters`, { title }),
  renameChapter: (id, chapter, title) => api.patch(`${admin(id)}/chapters/${chapter}`, { title }),
  deleteChapter: (id, chapter) => api.delete(`${admin(id)}/chapters/${chapter}`),
  moveChapter: (id, chapter, direction) => api.post(`${admin(id)}/chapters/${chapter}/move`, { direction }),
  upload: (id, chapter, data, config) => api.post(`${admin(id)}/chapters/${chapter}/lessons`, data, { timeout: 0, ...config, headers: { 'Content-Type': 'multipart/form-data' } }),
  updateLesson: (id, lesson, data) => api.patch(`${admin(id)}/lessons/${lesson}`, data),
  deleteLesson: (id, lesson) => api.delete(`${admin(id)}/lessons/${lesson}`),
  replace: (id, lesson, data, config) => api.put(`${admin(id)}/lessons/${lesson}/video`, data, { timeout: 0, ...config, headers: { 'Content-Type': 'multipart/form-data' } }),
  moveLesson: (id, lesson, direction) => api.post(`${admin(id)}/lessons/${lesson}/move`, { direction }),
  playback: (id, lesson, config) => api.post(`/lectures/courses/${id}/lessons/${lesson}/playback`, {}, config),
};
