import api from '../../../lib/http.js';
export const dashboardService = {
  get: year => api.get('/dashboard', { params: { year } }),
};
