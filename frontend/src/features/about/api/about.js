import axios from 'axios';
import api from '../../../lib/http.js';

const publicClient = axios.create({ baseURL: '/api/about', timeout: 60000 });
const fields = { photos: ['caption', 'order', 'isVisible'], instructors: ['teacherId', 'specialty', 'biography', 'order', 'isVisible'] };
export const aboutService = {
  get: async config => {
    const response = await publicClient.get('', config);
    const value = response.data;
    if (!value || typeof value !== 'object' || !value.settings || typeof value.settings !== 'object'
        || Array.isArray(value.settings) || !Array.isArray(value.photos) || !Array.isArray(value.instructors)) {
      throw Object.assign(new Error('About API returned an invalid response.'), { response: { data: {
        message: 'Không thể tải giới thiệu trung tâm: API trả dữ liệu không hợp lệ. Vui lòng thử lại hoặc liên hệ quản trị viên.',
      } } });
    }
    return response;
  },
  admin: config => api.get('/about/admin', config),
  settings: data => api.put('/about/admin', data),
  save: (type, id, values, image) => {
    const data = Object.fromEntries(fields[type].filter(key => values[key] !== undefined).map(key => [key, values[key]]));
    const url = `/about/admin/${type}${id ? `/${id}` : ''}`;
    const method = id ? 'put' : 'post';
    if (!image) return api[method](url, data);
    const form = new FormData();
    for (const [key, value] of Object.entries(data)) form.append(key, String(value));
    form.append('image', image);
    return api[method](url, form, { timeout: 0, headers: { 'Content-Type': 'multipart/form-data' } });
  },
  remove: (type, id) => api.delete(`/about/admin/${type}/${id}`),
};
