import axios from 'axios';
import { apiSession, invalidateApiSession, requireCurrentSession, storedToken } from './session.js';

const api = axios.create({
  baseURL: '/api',
  timeout: 60000,
  headers: { 'Content-Type': 'application/json' },
});

// Interceptor — tự động gắn token vào mọi request
api.interceptors.request.use((config) => {
  if (config.authAttempt === true) {
    config.sessionRevision = apiSession().revision;
    config.loginOwnerToken = storedToken();
    return config;
  }
  if (!requireCurrentSession()) throw new axios.CanceledError('Phiên đăng nhập đã thay đổi.');
  const { token, revision } = apiSession();
  config.sessionRevision = revision;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Interceptor — xử lý lỗi response
api.interceptors.response.use(
  response => {
    if (response.config.authAttempt === true) {
      if (response.config.sessionRevision !== apiSession().revision || response.config.loginOwnerToken !== storedToken()) throw new axios.CanceledError('Bỏ dữ liệu đăng nhập của phiên cũ.');
      return response;
    }
    if (!requireCurrentSession() || response.config.sessionRevision !== apiSession().revision) throw new axios.CanceledError('Bỏ dữ liệu của phiên cũ.');
    return response;
  },
  (error) => {
    if (error.config?.authAttempt === true) {
      if (error.config.sessionRevision !== apiSession().revision || error.config.loginOwnerToken !== storedToken()) return Promise.reject(new axios.CanceledError('Bỏ phản hồi đăng nhập của phiên cũ.'));
      return Promise.reject(error);
    }
    if (error.code === 'ERR_CANCELED' || !requireCurrentSession() || (error.config && error.config.sessionRevision !== apiSession().revision)) return Promise.reject(new axios.CanceledError('Bỏ phản hồi của phiên cũ.'));
    if (error.response?.status === 401) {
      invalidateApiSession();
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
