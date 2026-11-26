import api from '../../../lib/http.js';
export const authService = {
  getLearningAccess: config => api.get('/auth/learning-access', config),
  login: (data) => api.post('/auth/login', data, { authAttempt: true }),
  register: (data) => api.post('/auth/register', data),
  forgotPassword: data => api.post('/auth/forgot-password', data),
  resetPassword: data => api.post('/auth/reset-password', data),
  verifyEmail: data => api.post('/auth/verify-email', data),
  resendVerification: data => api.post('/auth/resend-verification', data),
  changePassword: (data) => api.put('/auth/change-password', data),
  getProfile: config => api.get('/auth/profile', config),
  updateProfile: data => api.put('/auth/profile', data),
  uploadAvatar: data => api.post('/auth/avatar', data, { timeout: 0, headers: { 'Content-Type': 'multipart/form-data' } }),
};
