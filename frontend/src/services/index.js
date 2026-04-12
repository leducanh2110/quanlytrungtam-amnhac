import api from './api';

export const authService = {
  login: (data) => api.post('/auth/login', data),
  register: (data) => api.post('/auth/register', data),
  changePassword: (data) => api.put('/auth/change-password', data),
};

export const courseService = {
  getAll: () => api.get('/courses'),
  getById: (id) => api.get(`/courses/${id}`),
  create: (data) => api.post('/courses', data),
  update: (id, data) => api.put(`/courses/${id}`, data),
  delete: (id) => api.delete(`/courses/${id}`),
};

export const classService = {
  getAll: (params) => api.get('/classes', { params }),
  getById: (id) => api.get(`/classes/${id}`),
  getMy: () => api.get('/classes/my'),
  getTeaching: () => api.get('/classes/teaching'),
  getByCourse: (courseId) => api.get(`/classes/by-course/${courseId}`),
  create: (data) => api.post('/classes', data),
  update: (id, data) => api.put(`/classes/${id}`, data),
  delete: (id) => api.delete(`/classes/${id}`),
  addStudent: (id, studentId) => api.post(`/classes/${id}/add-student`, { studentId }),
  removeStudent: (id, studentId) => api.delete(`/classes/${id}/remove-student`, { data: { studentId } }),
};

export const enrollmentService = {
  create: (data) => api.post('/enrollments', data),
  getAll: () => api.get('/enrollments/admin/list'),
  buyOnline: (data) => api.post('/enrollments/buy-online', data),
  redeemCode: (data) => api.post('/enrollments/redeem-code', data),
  registerOffline: (data) => api.post('/enrollments/register-offline', data),
};

export const userService = {
  getAll: (params) => api.get('/users', { params }),
  getTeachersPublic: () => api.get('/users/teachers/public'),
  getById: (id) => api.get(`/users/${id}`),
  create: (data) => api.post('/users', data),
  update: (id, data) => api.put(`/users/${id}`, data),
  delete: (id) => api.delete(`/users/${id}`),
};

export const learningPathService = {
  getAll: () => api.get('/learning-paths'),
  getByCourse: (courseId) => api.get(`/learning-paths/course/${courseId}`),
  getById: (id) => api.get(`/learning-paths/${id}`),
  create: (data) => api.post('/learning-paths', data),
  update: (id, data) => api.put(`/learning-paths/${id}`, data),
  delete: (id) => api.delete(`/learning-paths/${id}`),
};

export const assignmentService = {
  getMy: () => api.get('/assignments/my'),
  getByClass: (classId) => api.get(`/assignments/class/${classId}`),
  getById: (id) => api.get(`/assignments/${id}`),
  create: (data) => api.post('/assignments', data),
  update: (id, data) => api.put(`/assignments/${id}`, data),
  delete: (id) => api.delete(`/assignments/${id}`),
};

export const submissionService = {
  getMy: () => api.get('/submissions/my'),
  getByAssignment: (assignmentId) => api.get(`/submissions/assignment/${assignmentId}`),
  submit: (data) => api.post('/submissions', data),
  update: (id, data) => api.put(`/submissions/${id}`, data),
  grade: (id, data) => api.put(`/submissions/${id}/grade`, data),
};

export const paymentService = {
  getAll: (params) => api.get('/payments', { params }),
  getById: (id) => api.get(`/payments/${id}`),
  create: (data) => api.post('/payments', data),
  update: (id, data) => api.put(`/payments/${id}`, data),
  delete: (id) => api.delete(`/payments/${id}`),
};

export const financeService = {
  getOverview: (params) => api.get('/finance/overview', { params }),
  getByCategory: (params) => api.get('/finance/by-category', { params }),
  getMonthly: (params) => api.get('/finance/monthly', { params }),
  getDaily: (params) => api.get('/finance/daily', { params }),
  getByPaymentMethod: (params) => api.get('/finance/by-payment-method', { params }),
  getTuitionByCourse: (params) => api.get('/finance/tuition-by-course', { params }),
  compare: (params) => api.get('/finance/compare', { params }),
};

export const productService = {
  getAll: (params) => api.get('/products', { params }),
  getById: (id) => api.get(`/products/${id}`),
  getFeatured: () => api.get('/products/featured/list'),
  getByCategory: (cat) => api.get(`/products/category/${cat}`),
  create: (formData) => api.post('/products', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  update: (id, data) => api.put(`/products/${id}`, data),
  delete: (id) => api.delete(`/products/${id}`),
  updateStock: (id, data) => api.patch(`/products/${id}/stock`, data),
};

export const materialService = {
  getAll: (params) => api.get('/materials', { params }),
  getByCourse: (courseId) => api.get(`/materials/course/${courseId}`),
  getById: (id) => api.get(`/materials/${id}`),
  upload: (formData) => api.post('/materials', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  update: (id, data) => api.put(`/materials/${id}`, data),
  replaceFile: (id, formData) => api.put(`/materials/${id}/replace-file`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  delete: (id) => api.delete(`/materials/${id}`),
  download: (id) => api.get(`/materials/${id}/download`, { responseType: 'blob' }),
};

export const orderService = {
  create: (data) => api.post('/orders', data),
  getMy: () => api.get('/orders/my'),
  getAll: () => api.get('/orders'),
  updateStatus: (id, data) => api.patch(`/orders/${id}/status`, data),
};
