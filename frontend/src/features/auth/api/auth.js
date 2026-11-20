import api from '../../../lib/http.js';
export const authService = {
  getLearningAccess: () => api.get('/auth/learning-access'),
  login: (data) => api.post('/auth/login', data),
  register: (data) => api.post('/auth/register', data),
  forgotPassword: data => api.post('/auth/forgot-password', data),
  resetPassword: data => api.post('/auth/reset-password', data),
  verifyEmail: data => api.post('/auth/verify-email', data),
  resendVerification: data => api.post('/auth/resend-verification', data),
  changePassword: (data) => api.put('/auth/change-password', data),
  getProfile: () => api.get('/auth/profile'),
  updateProfile: data => api.put('/auth/profile', data),
  uploadAvatar: data => api.post('/auth/avatar', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
};
