import api from '../../../lib/http.js';

const retryableLoginError = error => !error.response
  ? ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error.code)
  : [502, 503, 504].includes(error.response.status);

async function loginWithRecovery(data) {
  for (let attempt = 0; ; attempt++) {
    try { return await api.post('/auth/login', data, { authAttempt: true, timeout: 120000 }); }
    catch (error) {
      if (attempt >= 1 || !retryableLoginError(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, 900));
    }
  }
}

export const authService = {
  getLearningAccess: config => api.get('/auth/learning-access', config),
  login: loginWithRecovery,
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
