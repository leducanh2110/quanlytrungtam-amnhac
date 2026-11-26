import api from '../../../lib/http.js';
export const submissionService = {
  getMy: config => api.get('/submissions/my', config),
  getByAssignment: (assignmentId) => api.get(`/submissions/assignment/${assignmentId}`),
  submit: (data) => api.post('/submissions', data),
  update: (id, data) => api.put(`/submissions/${id}`, data),
  grade: (id, data) => api.put(`/submissions/${id}/grade`, data),
};
