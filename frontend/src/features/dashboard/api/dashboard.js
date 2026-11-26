import api from '../../../lib/http.js';
export const dashboardService = {
  get: (year, config) => api.get('/dashboard', { ...config, params: { year } }),
};
