import api from '../../../lib/http.js';
export const submissionService = {
  getMy: () => api.get('/submissions/my'),
  getByAssignment: (assignmentId) => api.get(`/submissions/assignment/${assignmentId}`),
  submit: (data) => api.post('/submissions', data),
  update: (id, data) => api.put(`/submissions/${id}`, data),
  grade: (id, data) => api.put(`/submissions/${id}/grade`, data),
};
