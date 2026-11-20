import api from '../../../lib/http.js';
const admin = id => `/lectures/admin/courses/${id}`;
export const lectureService = {
  mine: () => api.get('/lectures/mine'),
  content: id => api.get(`/lectures/courses/${id}`),
  adminContent: id => api.get(admin(id)),
  trial: id => api.get(`/lectures/courses/${id}/trial`),
  adminTrial: id => api.get(`${admin(id)}/trial`),
  saveTrial: (id, data, config) => api.put(`${admin(id)}/trial`, data, { ...config, headers: { 'Content-Type': 'multipart/form-data' } }),
  deleteTrial: id => api.delete(`${admin(id)}/trial`),
  addChapter: (id, title) => api.post(`${admin(id)}/chapters`, { title }),
  renameChapter: (id, chapter, title) => api.patch(`${admin(id)}/chapters/${chapter}`, { title }),
  deleteChapter: (id, chapter) => api.delete(`${admin(id)}/chapters/${chapter}`),
  moveChapter: (id, chapter, direction) => api.post(`${admin(id)}/chapters/${chapter}/move`, { direction }),
  upload: (id, chapter, data, config) => api.post(`${admin(id)}/chapters/${chapter}/lessons`, data, { ...config, headers: { 'Content-Type': 'multipart/form-data' } }),
  updateLesson: (id, lesson, data) => api.patch(`${admin(id)}/lessons/${lesson}`, data),
  deleteLesson: (id, lesson) => api.delete(`${admin(id)}/lessons/${lesson}`),
  replace: (id, lesson, data, config) => api.put(`${admin(id)}/lessons/${lesson}/video`, data, { ...config, headers: { 'Content-Type': 'multipart/form-data' } }),
  moveLesson: (id, lesson, direction) => api.post(`${admin(id)}/lessons/${lesson}/move`, { direction }),
  playback: (id, lesson, config) => api.post(`/lectures/courses/${id}/lessons/${lesson}/playback`, {}, config),
};
