// Runs the built React app in a fresh headless browser against API fixtures.
// No connection to MongoDB, SePay or SMTP is made.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const express = require('express');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const root = path.resolve(__dirname, '../..');
const user = { id: '0123456789abcdef01234567', name: 'Học viên', email: 'student@example.com', role: 'student', phoneNumber: '', avatar: '' };
const emptyBuyer = { id: '999999999999999999999999', name: 'Học viên lớp chưa mua hàng', email: 'empty@example.com', role: 'student' };
const category = { _id: '0123456789abcdef01234560', name: 'Guitar Acoustic', slug: 'guitar-acoustic', order: 0 };
const otherCategory = { _id: '0123456789abcdef01234570', name: 'Guitar Điện', slug: 'guitar-dien', order: 1 };
const categories = [category, otherCategory];
const courses = [
    { _id: '0123456789abcdef01234561', slug: 'guitar-co-ban', title: 'Guitar Cơ Bản', description: 'Học guitar từ những hợp âm đầu tiên.', image: '/uploads/course-images/01234567-89ab-cdef-0123-456789abcde1.jpg', price: 100000, duration: '3 tháng', category, onlineFormats: ['self_paced', 'one_to_one', 'group'] },
    { _id: '0123456789abcdef01234562', slug: 'guitar-nang-cao', title: 'Guitar Nâng Cao', description: 'Học fingerstyle nâng cao.', image: '/uploads/course-images/01234567-89ab-cdef-0123-456789abcde2.jpg', price: 200000, category: otherCategory, onlineFormats: ['self_paced'] },
];
const enrollmentIds = ['0123456789abcdef01234563', '0123456789abcdef01234564'];
const lessons = [{ _id: '0123456789abcdef01234565', title: 'Hợp âm đầu tiên', resources: [] }, { _id: '0123456789abcdef01234566', title: 'Nhịp điệu', resources: [] }];
const teacherAccounts = [
    { _id: '0123456789abcdef01234701', name: 'Giảng viên An', email: 'an@example.com', role: 'teacher' },
    { _id: '0123456789abcdef01234702', name: 'Giảng viên Bình', email: 'binh@example.com', role: 'teacher' },
];
const coupon = { _id: '0123456789abcdef01234567', code: 'TEST20', discountType: 'percentage', discountValue: 20, minOrderAmount: 0, usedCount: 0, usageLimit: null, applicableCourses: [], isActive: true };
const state = { order: null, paid: false, complete: new Set(), completeOther: new Set(), coupons: [coupon], orderQuery: null, failCourses: false, hasEnrollment: false, contact: null };
const summary = (index = 0) => ({ enrollment: enrollmentIds[index], enrollmentType: 'online_self_paced', course: courses[index], totalLessons: 2,
    completedLessons: [...(index ? state.completeOther : state.complete)], completedCount: (index ? state.completeOther : state.complete).size,
    percentage: (index ? state.completeOther : state.complete).size * 50, completedThisWeek: (index ? state.completeOther : state.complete).size });
const payment = () => state.order && ({ ...state.order, status: state.paid ? 'paid' : 'pending', emailSentAt: state.paid ? new Date().toISOString() : null });
const learningFlags = () => {
    if (state.customerRole === 'guest') return { role: 'guest', hasSelfPaced: false, hasLiveLearning: false,
        hasEnrollment: false, canUseLearning: false, canPayTuition: !!state.tuitionBill };
    if (state.pendingOnly) return { hasSelfPaced: false, hasLiveLearning: false, hasEnrollment: false, canUseLearning: false, canPayTuition: !!state.tuitionBill };
    const hasSelfPaced = state.studentGroup ? ['self', 'both'].includes(state.studentGroup) : state.hasEnrollment;
    const hasLiveLearning = state.studentGroup ? ['live', 'both'].includes(state.studentGroup) : !!state.liveMonthly;
    return { ...(state.customerRole ? { role: state.customerRole } : {}), hasSelfPaced, hasLiveLearning, hasEnrollment: hasSelfPaced || hasLiveLearning, canUseLearning: hasSelfPaced || hasLiveLearning };
};

function materialPdf() {
    const stream = 'BT /F1 22 Tf 50 760 Td (Guitar course - Study materials) Tj 0 -50 Td /F1 16 Tf (Chords: C - Am - F - G) Tj ET';
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
    let pdf = '%PDF-1.4\n'; const offsets = [];
    objects.forEach((object, index) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
    const xref = Buffer.byteLength(pdf);
    pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(pdf);
}
function materialAudio() {
    const wav = Buffer.alloc(8044, 128);
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
    wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(8000, 40);
    return wav;
}

async function main() {
    const candidates = [process.env.CHROME_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
    let executable;
    for (const candidate of candidates) { try { await fs.access(candidate); executable = candidate; break; } catch {} }
    if (!executable) throw new Error('Set CHROME_PATH to an installed Chrome or Edge executable.');
    await fs.access(path.join(root, 'frontend/dist/index.html'));
    const app = express(); app.use(express.json());
    app.use('/api', (req, res, next) => {
        if (req.method !== 'GET') {
            const key = req.originalUrl.split('?')[0];
            state.apiWrites ||= {}; state.apiWrites[key] = (state.apiWrites[key] || 0) + 1;
            const delay = state.delayWrites?.[key];
            if (!delay) return next();
            const timer = setTimeout(() => { if (!res.destroyed) next(); }, delay);
            res.once('close', () => clearTimeout(timer)); return;
        }
        const key = req.originalUrl.split('?')[0];
        state.apiReads ||= {}; state.activeReads ||= {}; state.maxReads ||= {}; state.abortedReads ||= {};
        state.apiReads[key] = (state.apiReads[key] || 0) + 1; state.activeReads[key] = (state.activeReads[key] || 0) + 1;
        state.maxReads[key] = Math.max(state.maxReads[key] || 0, state.activeReads[key]);
        let timer;
        res.once('close', () => { clearTimeout(timer); state.activeReads[key]--; if (!res.writableEnded) state.abortedReads[key] = (state.abortedReads[key] || 0) + 1; });
        if (state.failReads?.[key]) return res.status(503).json({ message: 'Tạm thời chưa kiểm tra được giao dịch thử nghiệm.' });
        const delay = state.delayReads?.[key];
        if (delay) { const json = res.json.bind(res); res.json = data => { timer = setTimeout(() => { if (!res.destroyed) json(data); }, delay); return res; }; }
        next();
    });
    const listReply = (req, rows, key) => {
        if (req.query.page === undefined && req.query.limit === undefined) return key === 'courses' ? rows : { [key]: rows, total: rows.length };
        const page = Number(req.query.page) || 1, limit = Number(req.query.limit) || 20;
        return { [key]: rows.slice((page - 1) * limit, page * limit), total: rows.length, page, limit, totalPages: Math.ceil(rows.length / limit) };
    };
    const searchMatches = (text, values) => !text || values.some(value => typeof value === 'string' && new RegExp(require('../../src/shared/utils/search.js')(text), 'i').test(value));
    app.get('/api/auth/profile', (req, res) => res.json(req.headers.authorization?.includes('test-empty') ? emptyBuyer : { ...user, role: req.headers.authorization?.includes('admin') ? 'admin' : req.headers.authorization?.includes('teacher') ? 'teacher' : state.customerRole || 'student' }));
    app.get('/api/auth/learning-access', (req, res) => res.json(req.headers.authorization?.includes('test-empty') ? { hasEnrollment: true, canUseLearning: true, hasSelfPaced: false, hasLiveLearning: true } : learningFlags()));
    app.get('/api/payment-operations', (req, res) => {
        assert.ok(req.headers.authorization?.includes('admin'));
        res.json({ items: [{ _id: '123', amount: 1000, references: ['GC12345678901234567890'], state: 'review', reason: 'AMOUNT_MISMATCH', createdAt: new Date().toISOString() }],
            total: 1, page: 1, pages: 1, reconciliation: { enabled: false },
            emailReview: [{ _id: '0123456789abcdef01234602', reference: 'GC12345678901234567890', emailDeliveryState: 'uncertain', emailWarnings: [] }] });
    });
    app.post('/api/payment-operations/:id/retry', (req, res) => { assert.ok(req.headers.authorization?.includes('admin')); state.operationRetries = (state.operationRetries || 0) + 1; res.json({ success: true }); });
    app.post('/api/payment-operations/emails/:id/resend', (req, res) => { assert.ok(req.headers.authorization?.includes('admin')); state.operationResends = (state.operationResends || 0) + 1; res.json({ success: true }); });
    const dashboardYear = Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()));
    state.dashboardRequests = [];
    app.get('/api/dashboard', (req, res) => {
        state.dashboardRequests.push(req.headers.authorization);
        if (!req.headers.authorization?.includes('admin')) return res.status(403).json({ message: 'Admin only' });
        if (state.failDashboard) return res.status(503).json({ message: 'Không thể tải thống kê thử nghiệm.' });
        const year = Number(req.query.year || dashboardYear);
        const months = Array.from({ length: 12 }, (_, index) => {
            const month = index + 1;
            const values = state.dashboardEmpty ? [0, 0, 0] : year === dashboardYear
                ? ({ 1: [3400000, 200000, 4], 3: [5000000, 0, 5], 11: [3200000, 100000, 4] }[month] || [0, 0, 0])
                : year === dashboardYear - 1 && month === 2 ? [800000, 200000, 1] : [0, 0, 0];
            return { month, label: `T${month}`, courses: values[0], digital: values[1], total: values[0] + values[1], orders: values[2] };
        });
        const revenue = months.reduce((sum, row) => ({ total: sum.total + row.total, courses: sum.courses + row.courses, digital: sum.digital + row.digital, orders: sum.orders + row.orders }), { total: 0, courses: 0, digital: 0, orders: 0 });
        res.json({ year, timeZone: 'Asia/Ho_Chi_Minh', generatedAt: new Date().toISOString(), availableYears: [dashboardYear, dashboardYear - 1, dashboardYear - 2],
            totals: state.dashboardEmpty ? { students: 0, teachers: 0, classes: 0, courses: 0, revenue: 0, paidOrders: 0 } : { students: 18, teachers: 4, classes: 8, courses: 5, revenue: 12900000, paidOrders: 14 },
            classStatus: [{ key: 'upcoming', label: 'Sắp tới', value: state.dashboardEmpty ? 0 : 3 }, { key: 'active', label: 'Đang học', value: state.dashboardEmpty ? 0 : 4 }, { key: 'finished', label: 'Đã kết thúc', value: state.dashboardEmpty ? 0 : 1 }],
            revenue: { ...revenue, months, undated: { orders: 0, amount: 0 } } });
    });
    app.post('/api/contacts', (req, res) => { state.contact = req.body; res.status(201).json({ message: 'Đã gửi yêu cầu liên hệ. Admin sẽ xem và phản hồi qua email bạn cung cấp.' }); });
    app.get('/api/contacts', (req, res) => res.json(state.contact ? [{ ...state.contact, _id: 'contact-test', status: 'new', createdAt: new Date().toISOString() }] : []));
    state.about = { settings: { headline: 'Một nơi để bắt đầu. Một hành trình để tiến bộ.', introduction: 'Từ hợp âm đầu tiên đến bài hát bạn yêu.', teamTitle: 'Đội ngũ giảng viên', teamIntroduction: '' }, photos: [], instructors: [] };
    state.aboutFiles = new Map(); state.aboutAdminRequests = 0; let aboutId = 2000;
    const aboutSort = values => values.slice().sort((a, b) => a.order - b.order || a._id.localeCompare(b._id));
    app.get('/api/about', (req, res) => {
        if (state.aboutHtml || (state.aboutSlashHtml && req.path.endsWith('/'))) return res.type('html').send('<!doctype html><div id="root"></div>');
        if (state.failAbout) return res.status(503).json({ message: 'Không thể tải giới thiệu thử nghiệm.' });
        res.json({ settings: state.about.settings, photos: aboutSort(state.about.photos.filter(item => item.isVisible)), instructors: aboutSort(state.about.instructors.filter(item => item.isVisible)) });
    });
    app.get('/uploads/about/:filename', (req, res) => {
        if (state.failImageVariants && req.query.w) return res.sendStatus(503);
        const file = state.aboutFiles.get(req.path); if (!file) return res.sendStatus(404);
        res.type(file.type).send(file.buffer);
    });
    app.use('/api/about/admin', (req, res, next) => {
        if (!req.headers.authorization?.includes('admin')) return res.status(403).json({ message: 'Admin only' });
        state.aboutAdminRequests++; next();
    });
    app.get('/api/about/admin', (req, res) => res.json({ ...state.about, photos: aboutSort(state.about.photos), instructors: aboutSort(state.about.instructors) }));
    app.put('/api/about/admin', (req, res) => { Object.assign(state.about.settings, req.body); res.json(state.about.settings); });
    const aboutUpload = require('multer')({ storage: require('multer').memoryStorage() }).single('image');
    const aboutPayload = req => {
        const values = { ...req.body };
        if (values.teacherId !== undefined) { const teacher = teacherAccounts.find(item => item._id === values.teacherId); assert.ok(teacher); values.name = teacher.name; }
        if (values.order !== undefined) values.order = Number(values.order);
        if (values.isVisible !== undefined) values.isVisible = values.isVisible === true || values.isVisible === 'true';
        if (req.file) {
            assert.ok(['image/jpeg', 'image/png'].includes(req.file.mimetype));
            values.image = `/uploads/about/${require('node:crypto').randomUUID()}.${req.file.mimetype === 'image/png' ? 'png' : 'jpg'}`;
            state.aboutFiles.set(values.image, { buffer: req.file.buffer, type: req.file.mimetype });
        }
        return values;
    };
    for (const type of ['photos', 'instructors']) {
        app.post(`/api/about/admin/${type}`, aboutUpload, (req, res) => {
            assert.ok(req.file); const item = { _id: (++aboutId).toString(16).padStart(24, '0'), order: 0, isVisible: true, ...aboutPayload(req) };
            state.about[type].push(item); res.status(201).json(item);
        });
        app.put(`/api/about/admin/${type}/:id`, aboutUpload, (req, res) => {
            const item = state.about[type].find(item => item._id === req.params.id);
            if (req.file) state.aboutFiles.delete(item.image);
            Object.assign(item, aboutPayload(req)); res.json(item);
        });
        app.delete(`/api/about/admin/${type}/:id`, (req, res) => {
            const index = state.about[type].findIndex(item => item._id === req.params.id);
            if (index >= 0) { state.aboutFiles.delete(state.about[type][index].image); state.about[type].splice(index, 1); }
            res.json({ message: 'Đã xóa nội dung giới thiệu.' });
        });
    }
    app.post('/api/online/activate', (req, res) => {
        if (req.body.code !== 'GC12345678901234567890') return res.status(400).json({ message: 'Mã không hợp lệ.' });
        state.hasEnrollment = true;
        res.json({ message: 'Đã kích hoạt khóa học.', enrollmentId: enrollmentIds[0], courseId: courses[0]._id, enrollmentType: 'online_self_paced' });
    });
    app.post('/api/auth/login', (req, res) => {
        if (state.loginScenario) {
            if (state.loginLockedUntil > Date.now()) return res.status(429).json({ code: 'LOGIN_RATE_LIMITED', message: 'Bạn đã đăng nhập sai 5 lần. Vui lòng chờ 5 phút trước khi thử lại.', retryAfterSeconds: Math.ceil((state.loginLockedUntil - Date.now()) / 1000) });
            if (req.body.email !== user.email || req.body.password !== 'correct123') {
                state.loginFailures = (state.loginFailures || 0) + 1;
                const code = req.body.email !== user.email ? 'ACCOUNT_NOT_FOUND' : 'INVALID_PASSWORD';
                if (state.loginFailures >= 5) state.loginLockedUntil = Date.now() + 300000;
                return res.status(401).json({ code, message: code === 'ACCOUNT_NOT_FOUND' ? 'Tài khoản không tồn tại.' : 'Mật khẩu không đúng.', attemptsRemaining: Math.max(0, 5 - state.loginFailures), ...(state.loginFailures >= 5 ? { retryAfterSeconds: 300 } : {}) });
            }
            state.loginFailures = 0;
        }
        res.json(req.body.email === 'admin@example.com' ? { token: 'test-admin', user: { ...user, role: 'admin' } }
            : req.body.email === 'empty@example.com' ? { token: 'test-empty', user: emptyBuyer } : { token: 'test-student', user });
    });
    app.post('/api/auth/register', (req, res) => res.status(201).json({ requiresEmailVerification: true, emailSent: true, message: 'Đăng ký thành công. Kiểm tra email để xác thực tài khoản trước khi đăng nhập.' }));
    app.post('/api/auth/resend-verification', (req, res) => res.json({ message: 'Vui lòng kiểm tra hộp thư và Spam.' }));
    app.post('/api/auth/forgot-password', (req, res) => res.json({ message: 'Nếu email đủ điều kiện, hệ thống sẽ gửi hướng dẫn.' }));
    app.post('/api/auth/verify-email', (req, res) => res.json({ message: 'Xác thực email thành công. Bạn có thể đăng nhập.' }));
    app.post('/api/auth/reset-password', (req, res) => { assert.equal(req.body.password, 'newSecret123'); assert.equal(req.body.token.length, 64); res.json({ message: 'Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới.' }); });
    app.put('/api/auth/profile', (req, res) => { Object.assign(user, req.body); res.json(user); });
    app.put('/api/auth/change-password', (req, res) => { assert.ok(req.headers.authorization); res.json({ sessionRevoked: true, message: 'Password changed.' }); });
    app.get('/api/categories', (req, res) => res.json(categories));
    app.post('/api/categories', (req, res) => { const item = { ...req.body, _id: '0123456789abcdef01234571', slug: 'new-category' }; categories.push(item); res.status(201).json(item); });
    app.put('/api/categories/:id', (req, res) => { const item = categories.find(item => item._id === req.params.id); Object.assign(item, req.body); res.json(item); });
    app.get('/api/courses', (req, res) => {
        if (state.failCourses) return res.status(503).json({ message: 'Không thể tải khóa học thử nghiệm.' });
        state.courseQueries ||= []; state.courseQueries.push({ ...req.query });
        let rows = courses.filter(course => searchMatches(req.query.search, [course.title, course.description]) && (!req.query.category || course.category?._id === req.query.category)
            && (req.query.minPrice === undefined || course.price >= Number(req.query.minPrice)) && (req.query.maxPrice === undefined || course.price <= Number(req.query.maxPrice)));
        if (req.query.sort === 'price_asc') rows = rows.toSorted((a, b) => a.price - b.price);
        if (req.query.sort === 'price_desc') rows = rows.toSorted((a, b) => b.price - a.price);
        if (req.query.view === 'options') rows = rows.map(({ _id, title }) => ({ _id, title }));
        res.json(listReply(req, rows, 'courses'));
    });
    const coursePhoto = await fs.readFile(path.join(root, 'frontend/public/media/guitar-study.jpg'));
    const courseImages = new Map(courses.map(course => [course.image, coursePhoto]));
    const courseUpload = require('multer')({ storage: require('multer').memoryStorage() }).single('image');
    state.courseUploads = [];
    const coursePayload = req => {
        const data = { ...req.body, price: Number(req.body.price), category: categories.find(item => item._id === req.body.category) || null };
        assert.equal(req.body.teacherName, undefined, 'course form must send the account ID, never a typed name');
        if (data.teacherId !== undefined) { const teacher = teacherAccounts.find(item => item._id === data.teacherId); data.teacherId = teacher?._id || null; data.teacherName = teacher?.name || ''; }
        if (typeof data.onlineFormats === 'string') data.onlineFormats = JSON.parse(data.onlineFormats);
        if (req.file) {
            assert.equal(req.file.mimetype, 'image/jpeg');
            data.image = `/uploads/course-images/${require('node:crypto').randomUUID()}.jpg`;
            courseImages.set(data.image, req.file.buffer); state.courseUploads.push(data.image);
        }
        return data;
    };
    app.get('/uploads/course-images/:file', (req, res) => courseImages.has(req.path) ? res.type('jpeg').send(courseImages.get(req.path)) : res.sendStatus(404));
    app.post('/api/courses', courseUpload, (req, res) => {
        assert.ok(req.file, 'new course must submit its image as multipart');
        const item = { ...coursePayload(req), _id: '0123456789abcdef01234603', slug: 'khoa-kiem-tra-anh' };
        courses.push(item); state.createdCourse = item; res.status(201).json(item);
    });
    app.put('/api/courses/:id', courseUpload, (req, res) => {
        const item = courses.find(item => item._id === req.params.id);
        if (req.file) courseImages.delete(item.image);
        Object.assign(item, coursePayload(req)); res.json(item);
    });
    app.delete('/api/courses/:id', (req, res) => {
        const index = courses.findIndex(item => item._id === req.params.id);
        if (index >= 0) { courseImages.delete(courses[index].image); courses.splice(index, 1); }
        res.json({ message: 'Đã xóa khóa học thử nghiệm.' });
    });
    app.get('/api/courses/:id', (req, res) => {
        if (state.missingCourse === req.params.id) return res.status(404).json({ message: 'Không tìm thấy khóa học thử nghiệm.' });
        const course = courses.find(course => [course._id, course.slug].includes(req.params.id)) || courses[0];
        const teacher = teacherAccounts.find(item => item._id === course.teacherId);
        const profile = teacher && aboutSort(state.about.instructors.filter(item => item.isVisible && item.teacherId === teacher._id))[0];
        res.json({ ...course, teacherName: teacher?.name || course.teacherName || '', instructorProfile: profile ? {
            _id: profile._id, name: teacher.name, image: profile.image, specialty: profile.specialty, biography: profile.biography,
        } : null });
    });
    app.get('/api/classes/by-course/:id', (req, res) => res.json({ classes: [] }));
    app.get('/api/users/teachers/public', (req, res) => {
        state.teacherRequests = (state.teacherRequests || 0) + 1;
        const reply = () => state.failTeachers ? res.status(503).json({ message: 'Không thể tải danh sách giảng viên thử nghiệm.' }) : res.json({ teachers: state.emptyTeachers ? [] : teacherAccounts });
        if (state.delayTeachers) setTimeout(reply, state.delayTeachers); else reply();
    });
    app.get('/api/users/teachers/admin', (req,res) => { assert.ok(req.headers.authorization?.includes('admin')); if(state.failTeachers) return res.status(503).json({message:'Không thể tải danh sách giảng viên thử nghiệm.'}); res.json({teachers:state.emptyTeachers ? [] : teacherAccounts}); });
    const accounts = [
        { _id: '0123456789abcdef01234572', name: 'Lan Học viên', email: 'lan@example.com', role: 'student', group: 'students', phoneNumber: '0901234567' },
        { _id: '0123456789abcdef01234573', name: 'Minh Giảng viên', email: 'minh@example.com', role: 'teacher', group: 'teachers' },
        { _id: '0123456789abcdef01234574', name: 'Khách mới', email: 'buyer@example.com', role: 'guest', group: 'guests' },
        { _id: '0123456789abcdef01234575', name: 'Admin', email: 'admin@example.com', role: 'admin', group: 'admins' },
    ];
    app.get('/api/users', (req, res) => {
        const users = accounts.filter(item => (!req.query.role || item.role === req.query.role) && (!req.query.search || [item.name, item.email, item.phoneNumber].some(value => value?.toLowerCase().includes(req.query.search.toLowerCase()))));
        res.json({ users, total: users.length });
    });
    app.put('/api/users/:id', (req, res) => { const item = accounts.find(item => item._id === req.params.id); Object.assign(item, req.body); res.json({ user: item }); });
    const advising = { _id: '0123456789abcdef01234576', course: courses[0], student: accounts[0], status: 'new', enrollment: { _id: enrollmentIds[0], enrollmentType: 'online_group', status: 'pending', classId: null }, messages: [{ _id: 'intro', role: 'student', text: 'Em muốn học lớp online buổi tối.', sentAt: new Date().toISOString() }] };
    const onlineClass = { _id: '0123456789abcdef01234577', name: 'Lớp online buổi tối', course: courses[0], teacher: { name: 'Minh Giảng viên' }, mode: 'online', status: 'upcoming', maxStudents: 10, students: [] };
    accounts[0].learning = {
        courses: [
            { _id: courses[0]._id, title: courses[0].title, throughClass: true, registrations: [{ _id: enrollmentIds[0], enrollmentType: 'online_self_paced', status: 'confirmed', activated: true }] },
            { _id: courses[1]._id, title: courses[1].title, throughClass: false, registrations: [{ _id: enrollmentIds[1], enrollmentType: 'online_1v1', status: 'pending', activated: false, class: { _id: '0123456789abcdef01234599', name: 'Lớp 1–1 chờ duyệt' } }] },
        ],
        classes: [{ _id: onlineClass._id, name: onlineClass.name, course: { _id: courses[0]._id, title: courses[0].title }, mode: 'online', status: 'upcoming', oneToOne: false }],
    };
    const liveEnrollmentId = '0123456789abcdef01234585';
    state.fees = []; state.feeOrders = new Map();
    const effectiveFee = fee => ({ ...fee, effectiveStatus: fee.status === 'paid' ? 'paid' : new Date(fee.dueDate) < new Date() ? 'overdue' : 'pending' });
    const feeStats = fees => fees.reduce((sum, fee) => ({ count: sum.count + 1, amount: sum.amount + fee.amount,
        paidCount: sum.paidCount + (fee.status === 'paid' ? 1 : 0), paidAmount: sum.paidAmount + (fee.status === 'paid' ? fee.amount : 0),
        unpaidCount: sum.unpaidCount + (fee.status !== 'paid' ? 1 : 0), unpaidAmount: sum.unpaidAmount + (fee.status !== 'paid' ? fee.amount : 0),
        overdueCount: sum.overdueCount + (effectiveFee(fee).effectiveStatus === 'overdue' ? 1 : 0) }),
    { count: 0, amount: 0, paidCount: 0, paidAmount: 0, unpaidCount: 0, unpaidAmount: 0, overdueCount: 0 });
    app.get('/api/classes/my', (req, res) => {
        if (state.failMyClasses) return res.status(503).json({ message: 'Không thể tải lịch học thử nghiệm.' });
        const tuitionBlocked = feeStats(state.fees).overdueCount > 0;
        res.json({ classes: learningFlags().hasLiveLearning ? [{ ...onlineClass, students: undefined, schedule: [{ day: 'Monday', time: '18:00', room: '' }, { day: 'Wednesday', time: '19:00', room: '' }], enrollmentType: 'online_group', tuitionBlocked, activationRequired: false, canAccessLearning: !tuitionBlocked, ...(!tuitionBlocked ? { meetingUrl: 'https://example.com/online-room' } : {}) }] : [], pendingEnrollments: learningFlags().hasLiveLearning ? [{ _id: '0123456789abcdef01234586', course: courses[1], enrollmentType: 'offline_1v1', status: 'pending', teacher: { name: 'Minh Giảng viên' }, preferredTime: 'Chiều thứ Bảy' }] : [] });
    });
    app.get('/api/assignments/my', (req, res) => res.json({ assignments: [] }));
    app.get('/api/submissions/my', (req, res) => res.json({ submissions: [] }));
    const feeList = (req, res) => {
        const fees = state.fees.filter(fee => (!req.query.period || fee.period === req.query.period) && (!req.query.classId || fee.class?._id === req.query.classId));
        const rows = fees.map(effectiveFee).filter(fee => !req.query.status || fee.effectiveStatus === req.query.status);
        res.json({ fees: rows, summary: feeStats(fees), byClass: fees.length ? [{ _id: onlineClass._id, classId: onlineClass._id, className: onlineClass.name, courseTitle: courses[0].title, ...feeStats(fees) }] : [], total: rows.length, totalPages: rows.length ? 1 : 0 });
    };
    app.get('/api/monthly-fees/mine', feeList); app.get('/api/monthly-fees', feeList);
    app.get('/api/enrollments/admin/list', (req, res) => res.json([{ _id: liveEnrollmentId, course: courses[0], student: { _id: user.id, name: user.name, email: user.email }, classId: onlineClass, enrollmentType: 'online_group', status: 'confirmed' }]));
    app.post('/api/monthly-fees', (req, res) => {
        assert.ok(req.headers.authorization?.includes('admin'));
        const exists = state.fees.some(fee => fee.period === req.body.period);
        if (!exists) state.fees.push({ _id: '0123456789abcdef01234584', title: req.body.title, period: req.body.period, amount: req.body.amount,
            dueDate: `${req.body.dueDate}T23:59:59.999+07:00`, status: 'pending', course: courses[0], class: onlineClass,
            student: { _id: user.id, name: user.name, email: user.email }, studentName: user.name, studentEmail: user.email,
            className: onlineClass.name, courseTitle: courses[0].title, enrollmentType: 'online_group', enrollment: liveEnrollmentId });
        res.status(201).json({ created: exists ? 0 : 1, existing: exists ? 1 : 0, conflicts: [], message: exists ? 'Đã tạo 0 thông báo học phí; 1 thông báo đã có.' : 'Đã tạo 1 thông báo học phí; 0 thông báo đã có.' });
    });
    app.post('/api/monthly-fees/:id/checkout', (req, res) => {
        const fee = state.fees.find(fee => fee._id === req.params.id); assert.ok(fee);
        if (!state.feeOrders.has(fee._id)) state.feeOrders.set(fee._id, { _id: '0123456789abcdef01234583', kind: 'tuition', amount: fee.amount, status: 'pending', reference: 'GC0123456789ABCDEF0123', bank: 'Test Bank', accountNumber: '123456', qrUrl: 'https://vietqr.app/img?amount=100000' });
        res.json(state.feeOrders.get(fee._id));
    });
    app.get('/api/monthly-fees/:id/checkout', (req, res) => res.json(state.feeOrders.get(req.params.id)));
    app.get('/api/monthly-fees/:id', (req, res) => res.json(effectiveFee(state.fees.find(fee => fee._id === req.params.id))));
    app.get('/api/classes', (req, res) => state.failClasses ? res.status(503).json({ message: 'Không thể tải lớp học thử nghiệm.' }) : res.json(listReply(req,
        [onlineClass, { ...onlineClass, _id: 'full', name: 'Lớp đã đầy', maxStudents: 1, students: ['occupied'] }, { ...onlineClass, _id: 'offline', name: 'Lớp offline', mode: 'offline', course: courses[1] }, { ...onlineClass, _id: 'no-teacher', name: 'Chưa có giảng viên', teacher: null }]
            .filter(item => searchMatches(req.query.search, [item.name, item.course?.title, item.teacher?.name])), 'classes')));
    const materials = [
        { _id: 'material-1', title: 'Hợp âm cơ bản', description: 'Vòng hòa thanh C Am F G', originalName: 'chords.[v1].pdf', fileType: 'pdf', category: 'tai_lieu_ly_thuyet', course: courses[0], uploadedBy: accounts[1], tags: ['guitar'], fileSize: 1024 },
        { _id: 'material-2', title: 'Sheet nhạc Đệm hát', description: 'Bản nhạc luyện tập', originalName: 'dem-hat.png', fileType: 'image', category: 'sheet_nhac', course: courses[0], uploadedBy: accounts[1], fileSize: 2048 },
        { _id: 'material-3', title: 'Backing Track Blues', description: 'Nhịp shuffle', originalName: 'blues.wav', fileType: 'audio', category: 'backing_track', course: courses[1], uploadedBy: accounts[3], tags: ['blues'], fileSize: 4096 },
    ];
    app.get('/api/materials', (req, res) => state.failMaterials ? res.status(503).json({ message: 'Không thể tải tài liệu thử nghiệm.' }) : res.json(listReply(req,
        materials.filter(item => (!req.query.category || item.category === req.query.category)
            && searchMatches(req.query.search, [item.title, item.description, item.originalName, item.course?.title, item.uploadedBy?.name, ...(item.tags || [])])), 'materials')));
    const materialAuth = (req, res, next) => {
        assert.match(req.headers.authorization || '', /^Bearer test-/);
        if (state.previewDenied) return res.status(403).json({ code: 'TUITION_OVERDUE', message: 'Học phí đã quá hạn. Vui lòng thanh toán để tiếp tục học.' });
        next();
    };
    app.get('/api/materials/course/:id', materialAuth, (req, res) => res.json({ materials: materials.filter(material => material.course._id === req.params.id) }));
    app.get('/api/materials/:id', materialAuth, (req, res) => res.json(materials.find(material => material._id === req.params.id)));
    const materialData = (req, res) => {
        const material = materials.find(material => material._id === req.params.id);
        const kind = state.previewKind || material.fileType;
        if (kind === 'unsupported') return res.status(415).json({ message: 'Định dạng này chưa hỗ trợ xem trực tiếp. Bạn có thể tải file về để mở.' });
        const data = kind === 'pdf' ? materialPdf() : kind === 'audio' ? materialAudio() : kind === 'image' ? Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64') : Buffer.from('unsupported-video-codec');
        if (req.path.endsWith('/download')) { state.materialDownloads = (state.materialDownloads || 0) + 1; res.attachment(material.originalName); }
        res.type({ pdf: 'application/pdf', audio: 'audio/wav', image: 'image/png', video: 'video/mp4' }[kind]).send(data);
    };
    app.get('/api/materials/:id/preview', materialAuth, materialData);
    app.get('/api/materials/:id/download', materialAuth, materialData);
    app.get('/api/online/conversations', (req, res) => res.json([advising]));
    app.get('/api/online/conversations/:id', (req, res) => res.json(advising));
    app.post('/api/online/conversations/:id/messages', (req, res) => { advising.status = 'advising'; advising.messages.push({ _id: 'reply', role: req.headers.authorization?.includes('admin') ? 'admin' : 'student', text: req.body.text, sentAt: new Date().toISOString() }); res.json(advising); });
    app.post('/api/online/conversations/:id/assign', (req, res) => { assert.equal(req.body.classId, onlineClass._id); advising.status = 'assigned'; advising.enrollment.classId = onlineClass._id; onlineClass.students.push(accounts[0]._id); res.json({ message: 'Đã xếp lớp online.' }); });
    app.get('/api/learning-paths/course/:id', (req, res) => res.json({ learningPaths: [] }));
    app.get('/api/coupons', (req, res) => res.json(state.coupons));
    app.post('/api/coupons', (req, res) => { const item = { ...req.body, _id: String(Date.now()), usedCount: 0 }; state.coupons.push(item); res.status(201).json(item); });
    app.put('/api/coupons/:id', (req, res) => { const item = state.coupons.find(item => item._id === req.params.id); Object.assign(item, req.body); res.json(item); });
    app.post('/api/coupons/validate', (req, res) => {
        const selected = courses.filter(course => req.body.items?.some(item => item.courseId === course._id) || req.body.courseId === course._id);
        const total = selected.reduce((sum, course) => sum + course.price, 0), discount = Math.round(total * 0.2);
        res.json({ valid: true, code: 'TEST20', couponId: coupon._id, originalAmount: total, discount, finalAmount: total - discount });
    });
    state.cartRequests = [];
    app.post('/api/cart/checkout', (req, res) => {
        assert.ok(req.body.items.every(item => item.productId || item.format === 'self_paced'));
        state.cartRequests.push(req.body);
        const selectedCourses = courses.filter(course => req.body.items.some(item => item.courseId === course._id));
        const selectedTabs = tabProducts.filter(product => req.body.items.some(item => item.productId === product._id));
        const courseTotal = selectedCourses.reduce((sum, item) => sum + item.price, 0);
        const originalAmount = courseTotal + selectedTabs.reduce((sum, item) => sum + item.price, 0);
        const discountAmount = req.body.couponCode ? Math.round(courseTotal * 0.2) : 0;
        state.hasEnrollment = true;
        state.paid = false;
        state.order = { _id: '0123456789abcdef01234568', kind: 'cart', enrollments: selectedCourses.map(course => enrollmentIds[courses.indexOf(course)]), amount: originalAmount - discountAmount, originalAmount, discountAmount, couponCode: req.body.couponCode,
            lineItems: selectedCourses.map(course => ({ course: course._id, enrollment: enrollmentIds[courses.indexOf(course)], title: course.title, price: course.price }))
                .concat(selectedTabs.map(product => ({ product: product._id, title: product.title, price: product.price }))),
            reference: 'GC12345678901234567890', bank: 'Test Bank', accountNumber: '123456', qrUrl: 'https://vietqr.app/img?amount=' + (originalAmount - discountAmount) };
        res.json(payment());
    });
    app.get('/api/cart/orders/:id', (req, res) => res.json(payment()));
    app.get('/api/online/enrollments', (req, res) => res.json([...courses.map((course, index) => ({ _id: enrollmentIds[index], course,
        enrollmentType: 'online_self_paced', status: state.paid ? 'confirmed' : 'pending', activatedAt: state.paid ? new Date().toISOString() : null, checkout: payment() })),
        ...(state.liveMonthly ? [{ _id: liveEnrollmentId, course: courses[0], classId: onlineClass, enrollmentType: 'online_group', status: 'confirmed', activatedAt: new Date().toISOString(), tuitionBlocked: feeStats(state.fees).overdueCount > 0 }] : [])]));
    app.get('/api/online/enrollments/:id/content', (req, res) => res.json({ title: courses[0].title, lessons, class: null }));
    const lectureChapters = ['0123456789abcdef01234591', '0123456789abcdef01234592'];
    state.lectureOutlines = new Map(courses.map((course, index) => [course._id, { _id: course._id, title: course.title, totalLessons: 2,
        chapters: [{ _id: lectureChapters[index], title: index ? 'Kỹ thuật fingerstyle' : 'Chương 1: Làm quen guitar', lessons: lessons.map((lesson, lessonIndex) => ({ ...lesson,
            _id: index ? `0123456789abcdef0123459${lessonIndex + 3}` : lesson._id,
            title: index ? ['Rải ngón', 'Luyện giai điệu'][lessonIndex] : lesson.title,
            chapterId: lectureChapters[index], hasUploadedVideo: true, originalName: 'guitar-lesson.webm', fileSize: 1024 })) }] }]));
    app.get('/api/lectures/mine', (req, res) => res.json(courses.map((course, index) => ({ course, enrollmentId: enrollmentIds[index], canStudy: state.paid && !state.lectureNeedsActivation }))));
    const lectureRead = (req, res, next) => {
        if (state.lectureAccessRevoked && !req.headers.authorization?.includes('admin')) return res.status(403).json({ message: 'Bạn không còn quyền xem bài giảng của khóa học này.' });
        next();
    };
    app.get('/api/lectures/courses/:id', lectureRead, (req, res) => res.json({ ...state.lectureOutlines.get(req.params.id), enrollmentId: enrollmentIds[courses.findIndex(course => course._id === req.params.id)] }));
    app.get('/api/lectures/admin/courses/:id', (req, res) => { assert.ok(req.headers.authorization.includes('admin')); res.json(state.lectureOutlines.get(req.params.id)); });
    app.post('/api/lectures/courses/:id/lessons/:lesson/playback', lectureRead, (req, res) => {
        assert.match(req.headers.authorization, /^Bearer test-/);
        const url = `/api/lectures/courses/${req.params.id}/lessons/${req.params.lesson}/video`;
        res.cookie('lecture_fixture', 'allowed', { httpOnly: true, sameSite: 'lax', path: url }); res.json({ url });
    });
    app.get('/api/lectures/courses/:id/lessons/:lesson/video', (req, res) => {
        assert.ok(req.headers.cookie?.includes('lecture_fixture=allowed'));
        res.type('video/webm').send(state.lectureVideo);
    });
    let lectureId = 200;
    const lectureReply = (req, res) => {
        const outline = state.lectureOutlines.get(req.params.id); outline.totalLessons = outline.chapters.reduce((total, chapter) => total + chapter.lessons.length, 0); res.json(outline);
    };
    app.post('/api/lectures/admin/courses/:id/chapters', (req, res) => { state.lectureOutlines.get(req.params.id).chapters.push({ _id: (++lectureId).toString(16).padStart(24, '0'), title: req.body.title, lessons: [] }); lectureReply(req, res); });
    app.patch('/api/lectures/admin/courses/:id/chapters/:chapter', (req, res) => { state.lectureOutlines.get(req.params.id).chapters.find(chapter => chapter._id === req.params.chapter).title = req.body.title; lectureReply(req, res); });
    app.delete('/api/lectures/admin/courses/:id/chapters/:chapter', (req, res) => { const outline = state.lectureOutlines.get(req.params.id); outline.chapters = outline.chapters.filter(chapter => chapter._id !== req.params.chapter); lectureReply(req, res); });
    const lectureUpload = require('multer')({ storage: require('multer').memoryStorage(), limits: { fileSize: 1024 * 1024 } }).single('video');
    const trials = new Map(); let trialRevision = 0;
    const trialData = (id, admin = false) => {
        const video = trials.get(id);
        return { trial: video ? { title: video.title, url: `/api/lectures/courses/${id}/trial/video?v=${video.revision}`,
            ...(admin ? { originalName: video.name, size: video.bytes.length } : {}) } : null };
    };
    app.get('/api/lectures/courses/:id/trial', (req, res) => res.json(trialData(req.params.id)));
    app.get('/api/lectures/courses/:id/trial/video', (req, res) => {
        const video = trials.get(req.params.id); if (!video) return res.sendStatus(404);
        res.type('video/webm').send(video.bytes);
    });
    app.get('/api/lectures/admin/courses/:id/trial', (req, res) => { assert.ok(req.headers.authorization.includes('admin')); res.json(trialData(req.params.id, true)); });
    app.put('/api/lectures/admin/courses/:id/trial', lectureUpload, (req, res) => {
        assert.ok(req.headers.authorization.includes('admin')); assert.ok(req.file);
        if (state.failTrialUpload) return res.status(503).json({ message: 'Chưa thể lưu video học thử. Hãy thử lại.' });
        trials.set(req.params.id, { title: req.body.title, name: req.file.originalname, bytes: req.file.buffer, revision: ++trialRevision }); res.json(trialData(req.params.id, true));
    });
    app.delete('/api/lectures/admin/courses/:id/trial', (req, res) => { assert.ok(req.headers.authorization.includes('admin')); trials.delete(req.params.id); res.json({ trial: null }); });
    app.post('/api/lectures/admin/courses/:id/chapters/:chapter/lessons', lectureUpload, (req, res) => {
        assert.ok(req.file); state.lectureOutlines.get(req.params.id).chapters.find(chapter => chapter._id === req.params.chapter).lessons.push({ _id: (++lectureId).toString(16).padStart(24, '0'), title: req.body.title, chapterId: req.params.chapter, hasUploadedVideo: true, originalName: req.file.originalname, fileSize: req.file.size, resources: [] }); lectureReply(req, res);
    });
    app.patch('/api/lectures/admin/courses/:id/lessons/:lesson', (req, res) => {
        const outline = state.lectureOutlines.get(req.params.id), old = outline.chapters.find(chapter => chapter.lessons.some(lesson => lesson._id === req.params.lesson));
        const lesson = old.lessons.find(lesson => lesson._id === req.params.lesson); old.lessons = old.lessons.filter(item => item._id !== req.params.lesson);
        Object.assign(lesson, req.body); outline.chapters.find(chapter => chapter._id === req.body.chapterId).lessons.push(lesson); lectureReply(req, res);
    });
    app.put('/api/lectures/admin/courses/:id/lessons/:lesson/video', lectureUpload, (req, res) => {
        assert.ok(req.file); const lesson = state.lectureOutlines.get(req.params.id).chapters.flatMap(chapter => chapter.lessons).find(lesson => lesson._id === req.params.lesson);
        lesson.originalName = req.file.originalname; lesson.fileSize = req.file.size; lectureReply(req, res);
    });
    app.delete('/api/lectures/admin/courses/:id/lessons/:lesson', (req, res) => { for (const chapter of state.lectureOutlines.get(req.params.id).chapters) chapter.lessons = chapter.lessons.filter(lesson => lesson._id !== req.params.lesson); lectureReply(req, res); });
    app.post('/api/lectures/admin/courses/:id/lessons/:lesson/move', (req, res) => {
        const chapter = state.lectureOutlines.get(req.params.id).chapters.find(chapter => chapter.lessons.some(lesson => lesson._id === req.params.lesson));
        const from = chapter.lessons.findIndex(lesson => lesson._id === req.params.lesson), to = from + (req.body.direction === 'up' ? -1 : 1);
        if (chapter.lessons[to]) [chapter.lessons[from], chapter.lessons[to]] = [chapter.lessons[to], chapter.lessons[from]]; lectureReply(req, res);
    });
    app.get('/api/progress', (req, res) => res.json(state.paid ? [summary(), summary(1)] : []));
    app.get('/api/progress/:id', (req, res) => res.json(summary(Math.max(0, enrollmentIds.indexOf(req.params.id)))));
    app.post('/api/progress/:id/:action', (req, res) => { const index = Math.max(0, enrollmentIds.indexOf(req.params.id)), complete = index ? state.completeOther : state.complete; if (req.params.action === 'complete') complete.add(req.body.lessonId); else complete.delete(req.body.lessonId); res.json(summary(index)); });
    state.orderRequests = [];
    app.get('/api/orders/my', (req, res) => {
        if (state.digitalHistory) return res.json({ total: state.digitalHistory.length, totalPages: 1, page: 1, orders: state.digitalHistory });
        state.orderRequests.push(req.headers.authorization);
        if (req.headers.authorization?.includes('test-empty')) return res.json({ total: 0, totalPages: 0, page: 1, orders: [] });
        state.orderQuery = req.query;
        const response = { total: 21, totalPages: 2, page: Number(req.query.page || 1), orders: [{ _id: 'order', reference: 'GC12345678901234567890', kind: 'cart',
            amount: 240000, originalAmount: 300000, discountAmount: 60000, couponCode: 'TEST20', status: state.paid ? 'paid' : 'pending',
            createdAt: '2026-11-15T00:00:00Z', items: courses.map(course => ({ title: course.title, courseId: course._id })), enrollmentId: enrollmentIds[0] }] };
        if (state.delayBuyerOrders) setTimeout(() => res.json(response), 1200); else res.json(response);
    });
    // Preview-only products and staff data; these never enter the application source.
    const tabProduct = { _id: '0123456789abcdef01234601', title: 'Bản luyện hợp âm C – Am – F – G', description: 'Tài liệu luyện tập kèm video đánh mẫu.', category: 'tab', price: 30000, active: true, demoVideoUrl: 'https://example.com/demo' };
    const tabProducts = [tabProduct, { ...tabProduct, _id: '0123456789abcdef01234611', title: 'Bản nhạc Fingerstyle mùa thu', category: 'sheet', price: 50000 }];
    const tabOrders = [];
    state.tabRequests = [];
    app.post('/api/checkouts/:id/renew', (req, res) => {
        const order = tabOrders.find(item => item._id === req.params.id);
        assert.ok(req.headers['x-order-token']); assert.ok(order);
        if (order.status === 'cancelled' || new Date(order.expiresAt) <= new Date()) return res.status(410).json({ message: 'Đơn đã hủy sau 30 phút.' });
        res.json(order);
    });
    app.get('/api/tabs/products', (req, res) => state.tabListUnavailable ? res.status(503).json({ message: 'Không thể tải tab thử nghiệm.' }) : res.json(tabProducts.filter(item => item._id !== state.hiddenTabId)));
    app.get('/api/tabs/admin/products', (req, res) => res.json(tabProducts));
    app.get('/api/tabs/admin/orders', (req, res) => res.json(tabOrders));
    const tabImages = new Map();
    app.get('/uploads/tab-images/:file', (req, res) => tabImages.has(req.path) ? res.type('jpeg').send(tabImages.get(req.path)) : res.sendStatus(404));
    const tabUpload = require('multer')({ storage: require('multer').memoryStorage() }).fields([{ name: 'image', maxCount: 1 }, { name: 'tabFile', maxCount: 1 }]);
    const saveTab = (req, res) => {
        assert.ok(req.headers.authorization?.includes('admin'));
        const item = req.params.id ? tabProducts.find(item => item._id === req.params.id) : { _id: '0123456789abcdef01234999' };
        assert.ok(item); if (!req.params.id) { assert.ok(req.files?.image?.[0]); assert.ok(req.files?.tabFile?.[0]); tabProducts.push(item); }
        const cover = req.files?.image?.[0];
        if (cover) { if (item.image) tabImages.delete(item.image); item.image = `/uploads/tab-images/${require('node:crypto').randomUUID()}.jpg`; tabImages.set(item.image, cover.buffer); }
        Object.assign(item, req.body, { price: Number(req.body.price), active: req.body.active !== 'false' });
        if (req.files?.tabFile?.[0]) item.tabFilename = 'fixture-private.pdf';
        res.status(req.params.id ? 200 : 201).json(item);
    };
    app.post('/api/tabs/admin/products', tabUpload, saveTab);
    app.put('/api/tabs/admin/products/:id', tabUpload, saveTab);
    app.post('/api/tabs/orders', (req, res) => {
        assert.ok(req.headers['x-order-token']);
        state.tabRequests.push({ body: req.body, token: req.headers['x-order-token'], authorization: req.headers.authorization });
        const selected = tabProducts.filter(item => (req.body.productIds || [req.body.productId]).includes(item._id));
        const amount = selected.reduce((sum, item) => sum + item.price, 0);
        let nextId = BigInt('0x0123456789abcdef01234602') + BigInt(tabOrders.length);
        while (tabOrders.some(item => item._id === nextId.toString(16).padStart(24, '0'))) nextId++;
        const order = { _id: nextId.toString(16).padStart(24, '0'), kind: 'digital',
            productTitle: selected.map(item => item.title).join(', '), lineItems: selected.map(item => ({ product: item._id, title: item.title, price: item.price })),
            customerEmail: req.body.email, reference: 'GT12345678901234567890', amount, bank: 'Test bank', accountNumber: '123456', qrUrl: 'https://vietqr.app/img?amount=' + amount,
            status: 'pending', emailSentAt: null, expiresAt: new Date(Date.now() + 1800000).toISOString() };
        tabOrders.push(order); res.status(201).json(order);
    });
    app.get('/api/tabs/orders/:id', (req, res) => res.json(tabOrders.find(order => order._id === req.params.id)));
    app.post('/api/tabs/orders/:id/resend', (req, res) => state.resendUnavailable ? res.status(503).json({ message: 'Gửi email thử nghiệm đang tạm lỗi.' }) : res.json({ message: 'Đã tiếp nhận yêu cầu gửi lại tài liệu.' }));
    app.get('/api/online/admin/orders', (req, res) => res.json(state.order ? [{ ...payment(), student: user, emailAttempts: 0 }] : []));
    app.get('/api/classes/teaching', (req, res) => {
        if (state.teachingUnavailable) return res.status(503).json({ message: 'Không thể tải lớp đang dạy thử nghiệm.' });
        res.json({ classes: state.teachingEmpty ? [] : [
            { ...onlineClass, _id: '0123456789abcdef01234801', name: 'Lớp Guitar tại trung tâm', mode: 'offline', status: 'active',
                schedule: [{ day: 'Monday', time: '19:00', room: 'Phòng A1' }, { day: 'Wednesday', time: '18:30', room: 'Phòng B2' }, { day: 'Friday', time: '17:00' }],
                students: [{ _id: user.id, name: 'Nguyễn Minh An', email: 'minhan@example.test', phoneNumber: '0901234567' }, { _id: emptyBuyer.id, name: 'Trần Bình', email: '', phoneNumber: '' }] },
            { ...onlineClass, meetingUrl: 'https://meet.example.test/teacher-room', students: [], schedule: [{ day: 'Tuesday', time: '18:00' }] },
            { ...onlineClass, _id: '0123456789abcdef01234802', name: 'Lớp chờ xếp lịch', mode: 'offline', students: [], schedule: [] },
        ] });
    });
    app.get('/api/assignments/class/:id', (req, res) => res.json({ assignments: [] }));
    const threads = [], listeners = new Set(); let nextChatId = 100;
    const chatId = () => (++nextChatId).toString(16).padStart(24, '0');
    const actor = req => req.headers.authorization?.includes('admin') ? 'admin' : req.headers.authorization?.includes('teacher') ? 'teacher' : req.headers.authorization ? 'student' : req.headers['x-chat-token'];
    const chatGroup = thread => thread.owner === 'teacher' ? 'teachers' : thread.owner === 'student' && state.hasEnrollment ? 'students' : 'guests';
    const publish = thread => { for (const listener of listeners) if (listener.owner === 'admin' || listener.owner === thread.owner) listener.res.write(`event: update\ndata: ${JSON.stringify({ conversationId: thread._id })}\n\n`); };
    const owned = (req, res) => {
        const thread = threads.find(item => item._id === req.params.id);
        if (!thread || !actor(req) || (actor(req) !== 'admin' && actor(req) !== thread.owner)) { res.status(404).json({ message: 'Not found' }); return null; }
        return thread;
    };
    app.post('/api/chat/session', (req, res) => {
        const owner = actor(req); assert.ok(owner && owner !== 'admin');
        let thread = threads.find(item => item.owner === owner);
        if (!thread) { thread = { _id: chatId(), owner, name: owner === 'teacher' ? 'Giảng viên thử nghiệm' : owner === 'student' ? user.name : req.body.name, email: req.body.email || '', messages: [] }; threads.push(thread); }
        res.json({ _id: thread._id, name: thread.name });
    });
    app.get('/api/chat/inbox', (req, res) => {
        assert.equal(actor(req), 'admin');
        const items = threads.filter(item => item.messages.length).map(thread => ({ _id: thread._id, name: thread.name, email: thread.email, group: chatGroup(thread), lastMessage: thread.messages.at(-1), unreadCount: thread.messages.filter(message => message.authorType === 'participant' && (!thread.adminReadId || message._id > thread.adminReadId)).length }));
        res.json({ threads: items.filter(item => item.group === req.query.group), counts: ['teachers', 'students', 'guests'].map(group => ({ _id: group, total: items.filter(item => item.group === group).length, unread: items.filter(item => item.group === group).reduce((sum, item) => sum + item.unreadCount, 0) })) });
    });
    app.get('/api/chat/events', (req, res) => {
        assert.ok(actor(req)); res.setHeader('Content-Type', 'text/event-stream'); res.setHeader('Cache-Control', 'no-cache'); res.flushHeaders(); res.write('event: ready\ndata: {}\n\n');
        const listener = { owner: actor(req), res }; listeners.add(listener); res.on('close', () => listeners.delete(listener));
    });
    app.get('/api/chat/:id/messages', (req, res) => {
        const thread = owned(req, res); if (!thread) return;
        const messages = thread.messages.filter(item => !req.query.before || item._id < req.query.before);
        res.json({ messages: messages.slice(-50), hasMore: messages.length > 50, otherReadId: actor(req) === 'admin' ? thread.participantReadId : thread.adminReadId });
    });
    app.post('/api/chat/:id/messages', (req, res) => {
        const thread = owned(req, res); if (!thread) return;
        let message = thread.messages.find(item => item.clientId === req.body.clientId);
        if (!message) { message = { _id: chatId(), text: req.body.text, clientId: req.body.clientId, authorType: actor(req) === 'admin' ? 'admin' : 'participant', senderName: actor(req) === 'admin' ? 'Admin' : thread.name, sentAt: new Date().toISOString() }; thread.messages.push(message); publish(thread); }
        res.status(201).json(message);
    });
    app.post('/api/chat/:id/read', (req, res) => {
        const thread = owned(req, res); if (!thread) return;
        const key = actor(req) === 'admin' ? 'adminReadId' : 'participantReadId';
        if (!thread[key] || thread[key] < req.body.messageId) { thread[key] = req.body.messageId; publish(thread); }
        res.json({ success: true });
    });
    app.use('/api', (req, res) => res.status(404).json({ message: `Unknown fixture ${req.path}` }));
    app.get('/session-writer-fixture', (req, res) => res.type('html').send('<!doctype html><html><head><title>Storage test</title></head><body></body></html>'));
    app.use(express.static(path.join(root, 'frontend/dist')));
    app.get('*', (req, res) => res.sendFile(path.join(root, 'frontend/dist/index.html')));
    const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'guitar-ui-smoke-'));
    let browser, socket, closed = false;
    try {
        browser = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
            '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
        browser.on('error', error => { process.stderr.write(`${error.message}\n`); });
        let port;
        for (let attempt = 0; attempt < 150; attempt++) {
            try { port = Number((await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; } catch { await pause(100); }
        }
        if (!port) throw new Error('Headless browser did not start.');
        const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
        socket = new WebSocket(target.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
        let counter = 0; const pending = new Map(), exceptions = [];
        socket.addEventListener('message', event => {
            const data = JSON.parse(event.data);
            if (data.method === 'Runtime.exceptionThrown') exceptions.push(data.params.exceptionDetails.text);
            if (data.id && pending.has(data.id)) { const request = pending.get(data.id); pending.delete(data.id); clearTimeout(request.timer); data.error ? request.reject(new Error(data.error.message)) : request.resolve(data.result); }
        });
        const send = (method, params = {}) => new Promise((resolve, reject) => {
            const id = ++counter; const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 10000);
            pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
        });
        const evaluate = async (expression, userGesture = false) => {
            const value = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture });
            if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description || value.exceptionDetails.text);
            return value.result.value;
        };
        const wait = async (expression, label = expression) => {
            for (let attempt = 0; attempt < 150; attempt++) { if (await evaluate(expression)) return; await pause(100); }
            throw new Error(`UI wait failed: ${label}`);
        };
        const view = async url => {
            // Session-change guards may schedule a reload of the outgoing page.
            // Retry the blank navigation if that reload races with CDP.
            let blank = false;
            for (let attempt = 0; attempt < 3 && !blank; attempt++) {
                await send('Page.stopLoading');
                await send('Page.navigate', { url: 'about:blank' });
                for (let frame = 0; frame < 10 && !blank; frame++) {
                    blank = await evaluate('location.href === "about:blank"');
                    if (!blank) await pause(100);
                }
            }
            assert.ok(blank, 'browser must finish leaving the previous document');
            await send('Page.navigate', { url: `${base}${url}` }); await wait('!!document.querySelector("#root")?.children.length && !!document.querySelector("main")');
        };
        const click = async label => {
            await wait(`(() => { const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === ${JSON.stringify(label)}); return !!button && !button.disabled; })()`, `Button ready: ${label}`);
            return evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(item => item.textContent.trim() === ${JSON.stringify(label)}); if (!button || button.disabled) throw new Error('Missing or disabled button: ' + ${JSON.stringify(label)}); button.focus(); button.click(); })()`);
        };
        const clickLabel = label => evaluate(`(() => { const button = document.querySelector(${JSON.stringify('button[aria-label=' + JSON.stringify(label) + ']')}); if (!button || button.disabled) throw new Error('Missing or disabled action'); button.click(); })()`);
        const closeTopModal = async () => {
            await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        };
        const otherDocumentLogin = async (token, cachedUser) => {
            await evaluate(`new Promise(resolve => { const frame = document.createElement('iframe'); frame.id = 'session-writer'; frame.hidden = true; frame.onload = () => resolve(true); frame.src = '/session-writer-fixture'; document.body.appendChild(frame); })`);
            const write = `localStorage.setItem('user', ${JSON.stringify(JSON.stringify(cachedUser))}); localStorage.setItem('token', ${JSON.stringify(token)});`;
            try { await evaluate(`document.querySelector('#session-writer').contentWindow.eval(${JSON.stringify(write)})`); }
            catch (error) { if (!/context.*destroyed|Cannot find context/i.test(error.message)) throw error; }
        };
        const fill = (selector, value) => wait(`(() => { const input = document.querySelector(${JSON.stringify(selector)}); if (!(input instanceof HTMLInputElement) || input.disabled) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`, `Editable input ready: ${selector}`);
        const select = (selector, value) => evaluate(`(() => { const input = document.querySelector(${JSON.stringify(selector)}); input.value = ${JSON.stringify(value)}; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        const writeChat = value => evaluate(`(() => { const input = document.querySelector('textarea[aria-label="Nhập tin nhắn"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
        const sendChat = async value => { await writeChat(value); await evaluate(`document.querySelector('button[aria-label="Gửi tin nhắn"]').click()`); await wait(`document.querySelector('[role=log]').textContent.includes(${JSON.stringify(value)})`); await wait('!!document.querySelector("textarea:not(:disabled)")'); };
        const pass = text => process.stdout.write(`PASS ${text}\n`);
        const screenshots = await fs.mkdtemp(path.join(os.tmpdir(), 'dat-music-ui-results-'));
        await fs.mkdir(screenshots, { recursive: true });
        const downloadPath = path.join(screenshots, 'downloads');
        await fs.mkdir(downloadPath, { recursive: true });
        await fs.rm(path.join(downloadPath, 'chords.[v1].pdf'), { force: true });
        await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath });
        const screenshot = async name => {
            const capture = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
            await fs.writeFile(path.join(screenshots, name + '.png'), Buffer.from(capture.data, 'base64'));
        };
        await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
        await send('Page.addScriptToEvaluateOnNewDocument', { source: require('./cart-fixture.cjs') });
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*', '*vietqr.app*'] });
        if (process.argv.includes('--payment-learning-access')) {
            await view('/'); await require('./scenarios/payment-learning-access.cjs')({ evaluate, view, wait, pass, state, courses, enrollmentIds, user });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--phase-three')) {
            await view('/'); await require('./scenarios/phase-three.cjs')({ evaluate, view, wait, click, fill, pass, state, courses, materials, send, user });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--seo')) {
            await view('/'); await require('./scenarios/seo.cjs')({ evaluate, view, wait, pass, state, courses, user });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--phase-five')) {
            await view('/'); await require('./scenarios/phase-five.cjs')({ evaluate, view, wait, click, fill, pass, send, screenshot, state, courses, tabProducts, tabOrders, user });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--commerce-hardening')) {
            await view('/'); await require('./scenarios/commerce-hardening.cjs')({ evaluate, view, wait, click, fill, pass, send, state, courses, user, tabOrders, enrollmentIds, advising });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--login-tab-images')) {
            await view('/'); await require('./scenarios/login-tab-images.cjs')({ evaluate, view, wait, click, fill, pass, send, state, user, tabProducts, screenshots, coursePhoto });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--auth-controls')) {
            await view('/'); await require('./scenarios/auth-controls.cjs')({ send, evaluate, view, wait, fill, pass, courses });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--public-performance')) {
            await view('/'); await require('./scenarios/public-performance.cjs')({ send, evaluate, view, wait, pass, state, coursePhoto });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--customer-roles')) {
            await view('/'); await require('./scenarios/customer-roles.cjs')({ send, evaluate, view, wait, pass, state, user, courses, enrollmentIds });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        const teacherClassesScenario = () => require('./scenarios/teacher-classes.cjs')({ send, evaluate, view, wait, click, fill, closeTopModal, screenshot, pass, state });
        const tabCartScenario = () => require('./scenarios/tab-cart.cjs')({ send, evaluate, view, wait, click, fill, closeTopModal, screenshot, pass, state, courses, tabProducts, tabOrders, user });
        const tabPrivacyScenario = () => require('./scenarios/tab-privacy.cjs')({ evaluate, view, wait, click, fill, pass, tabOrders, user });
        const cartSelectionScenario = () => require('./scenarios/cart-selection.cjs')({ send, evaluate, view, wait, click, fill, screenshot, pass, state, courses, tabProducts, tabOrders });
        if (process.argv.includes('--cart-privacy')) {
            await view('/'); await require('./scenarios/cart-privacy.cjs')({ evaluate, view, wait, click, fill, pass, tabProducts });
            assert.deepEqual(exceptions, []); await send('Browser.close'); closed = true; return;
        }
        const courseInstructorScenario = () => require('./scenarios/course-instructor.cjs')({ send, evaluate, view, wait, screenshot, pass, state, courses, teacherAccounts, coursePhoto });
        const motionScenario = () => require('./scenarios/motion.cjs')({ send, evaluate, view, wait, click, clickLabel, fill, closeTopModal, screenshot, pass, user });
        if (process.argv.includes('--tab-privacy')) {
            await tabPrivacyScenario(); await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--motion')) {
            await view('/'); await motionScenario(); assert.deepEqual(exceptions, []);
            await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--course-instructor')) {
            await view('/'); await courseInstructorScenario(); assert.deepEqual(exceptions, []);
            await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--cart-selection')) {
            await view('/'); await cartSelectionScenario(); assert.deepEqual(exceptions, []);
            await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--tab-cart')) {
            await view('/'); await tabCartScenario(); assert.deepEqual(exceptions, []);
            await send('Browser.close'); closed = true; return;
        }
        if (process.argv.includes('--teacher-classes')) {
            await view('/'); await teacherClassesScenario(); assert.deepEqual(exceptions, []);
            await send('Browser.close'); closed = true; return;
        }
        await view('/'); await wait('document.body.textContent.includes("Chơi guitar.")'); await screenshot('home-desktop');
        state.lectureVideo = Buffer.from(await evaluate(`(async () => {
            const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 360;
            const context = canvas.getContext('2d'); context.fillStyle = '#172554'; context.fillRect(0, 0, 640, 360);
            context.fillStyle = '#ffffff'; context.font = '30px sans-serif'; context.fillText('Guitar - Video lesson', 60, 160); context.font = '20px sans-serif'; context.fillText('C - Am - F - G', 60, 210);
            const stream = canvas.captureStream(10), recorder = new MediaRecorder(stream, { mimeType: 'video/webm' }), chunks = [];
            recorder.ondataavailable = event => chunks.push(event.data);
            const done = new Promise(resolve => { recorder.onstop = resolve; }); recorder.start();
            let frame = 0; const animation = setInterval(() => { context.fillStyle = '#172554'; context.fillRect(60, 250, 500, 60); context.fillStyle = '#93c5fd'; context.fillText('Practice beat ' + (++frame), 60, 280); }, 100);
            await new Promise(resolve => setTimeout(resolve, 1500)); clearInterval(animation); recorder.stop(); await done; stream.getTracks().forEach(track => track.stop());
            const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer()); return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
        })()`), 'base64');
        const lectureVideoFile = path.join(screenshots, 'lecture-fixture.webm'); await fs.writeFile(lectureVideoFile, state.lectureVideo);
        const setLectureFile = async () => {
            const { root: node } = await send('DOM.getDocument'); const { nodeId } = await send('DOM.querySelector', { nodeId: node.nodeId, selector: 'input[name="video"]' });
            await send('DOM.setFileInputFiles', { nodeId, files: [lectureVideoFile] });
        };
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('nav[aria-label="Điều hướng chính"] a')].map(a => a.textContent.trim())`), ['Trang chủ', 'Khóa học', 'Kích hoạt khóa học', 'Tab & bản nhạc', 'About us']);
        const homeTitle = await evaluate('document.title');
        assert.equal(threads.length, 0, 'a closed chat bubble must not create a conversation');
        await clickLabel('Mở chat với admin'); await wait('document.querySelector("[data-chat-widget] [role=dialog]")?.textContent.includes("Bắt đầu trò chuyện")');
        assert.equal(await evaluate('document.title'), homeTitle, 'opening chat must preserve page SEO');
        await fill('form input', 'Khách thử nghiệm'); await fill('input[type=email]', 'guest@example.com'); await click('Nhắn tin ngay');
        await wait('!!document.querySelector("textarea:not(:disabled)")'); await sendChat('Khách cần tư vấn trực tiếp.');
        const guestThread = threads.find(thread => thread.name === 'Khách thử nghiệm'); assert.ok(guestThread);
        await wait(`document.body.textContent.includes('Cập nhật tin nhắn trực tiếp')`);
        const receivedAt = Date.now();
        await fetch(`${base}/api/chat/${guestThread._id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-admin' }, body: JSON.stringify({ text: 'Admin đã nhận lời nhắn của khách.', clientId: 'live-admin-reply' }) });
        await wait('document.querySelector("[role=log]").textContent.includes("Admin đã nhận lời nhắn của khách.")');
        assert.ok(Date.now() - receivedAt < 5000, 'incoming message should arrive over SSE before the polling interval');
        await screenshot('chat-bubble-desktop');
        await clickLabel('Đóng cửa sổ chat'); await wait('!document.querySelector("[data-chat-widget] [role=dialog]")');
        assert.equal(await evaluate('document.activeElement?.getAttribute("aria-label")'), 'Mở chat với admin');
        await clickLabel('Mở chat với admin'); await wait('document.querySelector("[role=log]")?.textContent.includes("Admin đã nhận lời nhắn của khách.")');
        assert.equal(threads.length, 1, 'reopening the bubble must reuse guest history');
        for (const width of [390, 320]) {
            await send('Emulation.setDeviceMetricsOverride', { width, height: width === 320 ? 568 : 844, deviceScaleFactor: 1, mobile: true });
            assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
            await wait('(() => { const panel = document.querySelector("[data-chat-widget] [role=dialog]").getBoundingClientRect(); const input = document.querySelector("textarea").getBoundingClientRect(); return panel.left >= 0 && panel.right <= innerWidth && panel.top >= 0 && panel.bottom <= innerHeight && input.bottom <= panel.bottom; })()', 'chat panel and composer fit the resized viewport');
            await screenshot(`chat-bubble-${width}`);
            await clickLabel('Thu gọn trò chuyện'); await wait('!document.querySelector("[data-chat-widget] [role=dialog]")');
            await clickLabel('Mở menu');
            assert.deepEqual(await evaluate('[...document.querySelectorAll("#public-mobile-nav a")].slice(0,5).map(item => item.textContent.trim())'), ['Trang chủ', 'Khóa học', 'Kích hoạt khóa học', 'Tab & bản nhạc', 'About us']);
            await clickLabel('Đóng menu'); await clickLabel('Mở chat với admin');
            await wait('document.querySelector("[role=log]")?.textContent.includes("Admin đã nhận lời nhắn của khách.")');
        }
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await wait('!document.querySelector("[data-chat-widget] [role=dialog]")');
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        pass('public navigation is reordered; the chat bubble sends/receives, preserves history and SEO, restores focus, closes with Escape and fits 390/320px');
        await view('/contact'); await wait('document.querySelector("[role=log]")?.textContent.includes("Admin đã nhận lời nhắn của khách.")');
        assert.equal(await evaluate('!!document.querySelector("[data-chat-widget]")'), false, 'the full chat page must not open a duplicate chat widget');
        pass('anonymous chat receives live admin replies and restores history after reload');
        await view('/contact/request'); await wait('!!document.querySelector("textarea[name=message]")');
        await fill('input[name=name]', 'Guest'); await fill('input[name=email]', 'guest@example.com'); await fill('input[name=subject]', 'Tư vấn guitar');
        await evaluate(`(() => { const area = document.querySelector('textarea[name=message]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, 'Tôi muốn được tư vấn khóa học guitar.'); area.dispatchEvent(new Event('input', { bubbles: true })); })()`);
        await click('Gửi liên hệ'); await wait('document.body.textContent.includes("Đã tiếp nhận liên hệ")'); assert.equal(state.contact.email, 'guest@example.com'); pass('public contact form submits without login');
        await view('/activate'); await wait('document.body.textContent.includes("Đăng nhập trước khi kích hoạt")');
        await evaluate(`document.querySelector('a[href="/login"][class*="bg-blue-600"]').click()`);
        await wait('document.title === "Đăng nhập | DAT music center"');
        await fill('input[type=email]', 'student@example.com'); await fill('input[type=password]', 'secret123'); await click('Đăng nhập');
        await wait('location.pathname === "/activate" && !!document.querySelector("input[name=activationCode]")');
        await clickLabel('Mở chat với admin'); await wait('!!document.querySelector("[data-chat-widget] textarea:not(:disabled)")');
        assert.equal(await evaluate('!!document.querySelector("[data-chat-widget] input[type=email]")'), false, 'signed-in users must not repeat guest onboarding');
        await sendChat('Học viên nhắn từ bong bóng.');
        assert.equal(threads.find(thread => thread.messages.some(message => message.text === 'Học viên nhắn từ bong bóng.'))?.owner, 'student');
        assert.equal(await evaluate('document.querySelector("[role=log]").textContent.includes("Khách cần tư vấn trực tiếp.")'), false, 'the guest conversation must not leak into the account conversation');
        await clickLabel('Đóng cửa sổ chat');
        pass('signed-in chat bubble uses the account conversation without exposing guest messages');
        await evaluate(`document.querySelector('button[aria-label="Mở menu tài khoản"]').click()`);
        await wait(`!!document.querySelector('nav[aria-label="Liên kết tài khoản"]')`);
        assert.deepEqual(await evaluate(`[...document.querySelectorAll('nav[aria-label="Liên kết tài khoản"] a')].map(a => a.textContent.trim())`), ['Lịch sử mua hàng', 'Nhắn tin với admin', 'Hồ sơ tài khoản']);
        await view('/dashboard'); await wait('location.pathname === "/student/orders"');
        assert.equal(await evaluate('[...document.querySelectorAll("aside nav a")].length'), 3); pass('unregistered buyer sees history, chat and profile and cannot open learning routes');
        await view('/consultations'); await wait('!!document.querySelector("textarea:not(:disabled)")'); await sendChat('Tài khoản chưa có khóa học vẫn nhắn tin được.');
        assert.equal(chatGroup(threads.find(thread => thread.owner === 'student')), 'guests'); pass('account without enrollment can message admin and belongs to guest inbox');
        await view('/activate'); await wait('!!document.querySelector("input[name=activationCode]")');
        await fill('input[name=activationCode]', 'GC12345678901234567890'); await click('Kích hoạt khóa học');
        await wait('document.body.textContent.includes("Kích hoạt thành công")');
        await evaluate(`document.querySelector('button[aria-label="Mở menu tài khoản"]').click()`);
        await wait(`!!document.querySelector('nav[aria-label="Liên kết tài khoản"] a[href="/student/lectures"]')`);
        assert.equal(await evaluate(`!!document.querySelector('nav[aria-label="Liên kết tài khoản"] a[href="/student/assignments"]')`), false);
        assert.equal(await evaluate(`!!document.querySelector('nav[aria-label="Liên kết tài khoản"] a[href="/student/online"]')`), false);
        pass('public activation returns from login and immediately enables only the self-study learning menu');
        assert.equal(chatGroup(threads.find(thread => thread.owner === 'student')), 'students');
        await evaluate('localStorage.setItem("token", "test-teacher"); localStorage.setItem("user", JSON.stringify({id:"teacher",name:"Giảng viên",role:"teacher"}))');
        await view('/consultations'); await wait('!!document.querySelector("textarea:not(:disabled)")'); await sendChat('Giảng viên trao đổi lịch dạy với admin.');
        assert.equal(chatGroup(threads.find(thread => thread.owner === 'teacher')), 'teachers'); pass('teachers can start direct admin chat without course registration');
        state.hasEnrollment = false;
        await evaluate('localStorage.removeItem("token"); localStorage.removeItem("user")');
        await view('/register'); await wait('document.title === "Đăng ký | DAT music center"');
        await fill('input[name=name]', 'Student'); await fill('input[name=email]', 'student@example.com');
        await fill('input[name=password]', 'secret123'); await fill('input[name=confirmPassword]', 'secret123'); await click('Đăng ký');
        await wait('location.pathname === "/verify-email" && document.body.textContent.includes("Kiểm tra email")');
        await view(`/verify-email#token=${'a'.repeat(64)}`); await wait('document.title === "Xác thực email | DAT music center"'); await click('Xác thực email');
        await wait('document.body.textContent.includes("Xác thực email thành công")'); assert.equal(await evaluate('location.hash'), ''); pass('registration requires email verification and token confirmation');
        await view('/forgot-password'); await wait('document.title === "Quên mật khẩu | DAT music center"'); await fill('input[type=email]', 'student@example.com'); await click('Gửi liên kết đặt lại mật khẩu');
        await wait('document.body.textContent.includes("Nếu email đủ điều kiện")');
        await view(`/reset-password#token=${'b'.repeat(64)}`); await wait('document.title === "Đặt lại mật khẩu | DAT music center"');
        await fill('input[aria-label="Mật khẩu mới"]', 'newSecret123'); await fill('input[aria-label="Xác nhận mật khẩu"]', 'newSecret123'); await click('Lưu mật khẩu mới');
        await wait('document.body.textContent.includes("Đã đặt lại mật khẩu")'); pass('forgot password and reset password forms');
        await view('/courses'); await wait('document.title === "Tất cả khóa học | DAT music center"'); await wait('document.body.textContent.includes("Guitar Cơ Bản")');
        await fill('input[aria-label="Giá từ (VNĐ)"]', '-1'); await wait('document.body.textContent.includes("Giá phải là số nguyên không âm.")');
        await click('Xóa bộ lọc'); await wait('document.body.textContent.includes("Guitar Cơ Bản")');
        state.failCourses = true; await view('/courses'); await wait('document.body.textContent.includes("Không thể tải khóa học thử nghiệm.")');
        state.failCourses = false; await click('Thử lại'); await wait('document.body.textContent.includes("Guitar Cơ Bản")'); pass('invalid filters and server errors recover without stale results');
        assert.equal(await evaluate('document.querySelectorAll("meta[name=description]").length'), 1);
        for (let i = 0; i < 2; i++) {
            await click('Thêm vào giỏ hàng');
            await wait('!!document.querySelector(".fixed.inset-0.z-50 select")');
            await wait('document.activeElement?.getAttribute("role") === "dialog"');
            assert.equal(await evaluate('document.querySelector("[data-modal-layer]").parentElement === document.body'), true);
            assert.equal(await evaluate('(() => { const r = document.querySelector("[role=dialog]").getBoundingClientRect(); return r.left >= 8 && r.top >= 8 && r.bottom <= innerHeight - 8 && r.right <= innerWidth - 8; })()'), true);
            assert.equal(await evaluate('document.body.style.overflow'), 'hidden');
            if (i === 0) {
                await screenshot('course-dialog-desktop');
                await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
                await wait('!document.querySelector("[role=dialog]")');
                assert.equal(await evaluate('document.activeElement.textContent.trim()'), 'Thêm vào giỏ hàng');
                assert.equal(await evaluate('document.body.style.overflow'), '');
                await click('Thêm vào giỏ hàng'); await wait('!!document.querySelector("[role=dialog]")');
            }
            assert.equal(await evaluate('document.querySelector(".fixed.inset-0.z-50 select").value'), '');
            assert.equal(await evaluate('[...document.querySelectorAll(".fixed.inset-0.z-50 button")].find(b => b.textContent.includes("Xác nhận thêm vào giỏ")).disabled'), true);
            assert.equal(await evaluate('JSON.parse(window.__cartFixture.getItem("guitar-center-cart") || "[]").length'), i);
            if (i === 0) {
                await evaluate('(() => { const select = document.querySelector(".fixed.inset-0.z-50 select"); select.value = "group"; select.dispatchEvent(new Event("change", { bubbles: true })); })()');
                await wait('!![...document.querySelectorAll(".fixed.inset-0.z-50 a")].find(a => a.textContent.includes("Đến trang đăng ký"))');
                assert.equal(await evaluate('JSON.parse(window.__cartFixture.getItem("guitar-center-cart") || "[]").length'), 0);
            }
            await evaluate('(() => { const select = document.querySelector(".fixed.inset-0.z-50 select"); select.value = "self_paced"; select.dispatchEvent(new Event("change", { bubbles: true })); })()');
            await click('Xác nhận thêm vào giỏ');
            await wait('!document.querySelector(".fixed.inset-0.z-50 select")');
        }
        assert.equal(await evaluate('JSON.parse(window.__cartFixture.getItem("guitar-center-cart")).every(item => item.format === "self_paced")'), true);
        assert.equal(await evaluate('JSON.parse(window.__cartFixture.getItem("guitar-center-cart")).length'), 2); pass('course list metadata and persistent cart');
        await evaluate('(() => { const items = JSON.parse(window.__cartFixture.getItem("guitar-center-cart")); delete items[1].format; window.__cartFixture.setItem("guitar-center-cart", JSON.stringify(items)); })()');
        await view('/cart'); await wait(`!!document.querySelector('select[aria-label^="Hình thức học"]:not(:disabled)')`);
        assert.equal(await evaluate('[...document.querySelectorAll("button")].find(b => b.textContent.includes("Đăng nhập để thanh toán")).disabled'), true);
        await evaluate(`(() => { const select = document.querySelector('select[aria-label^="Hình thức học"]'); select.value = "self_paced"; select.dispatchEvent(new Event("change", { bubbles: true })); })()`);
        await wait('!![...document.querySelectorAll("button")].find(item => item.textContent.includes("Đăng nhập để thanh toán") && !item.disabled)');
        pass('legacy cart requires an explicit study format before checkout');
        await click('Đăng nhập để thanh toán'); await wait('document.title === "Đăng nhập | DAT music center"');
        await fill('input[type=email]', 'student@example.com'); await fill('input[type=password]', 'secret123'); await click('Đăng nhập'); await wait('location.pathname === "/cart"');
        await wait(`!!document.querySelector('input[aria-label="Mã giảm giá"]:not(:disabled)')`); await fill('input[aria-label="Mã giảm giá"]', 'TEST20'); await click('Áp dụng'); await wait('document.body.textContent.includes("Đã áp dụng mã TEST20")');
        await click('Thanh toán'); await wait('document.body.textContent.includes("Đang chờ xác nhận tự động")'); await screenshot('cart-payment-desktop'); pass('login return path, coupon preview and aggregate QR');
        await view('/student/orders'); await wait(`[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Thanh toán QR' && !button.disabled)`); await click('Thanh toán QR');
        state.paid = true; await wait('document.body.textContent.includes("Đã xác nhận thanh toán")', 'aggregate QR refreshes from course polling');
        await closeTopModal(); await view(`/student/lectures?course=${courses[0]._id}`); await wait('document.body.textContent.includes("Hợp âm đầu tiên")');
        await wait('document.querySelector("main video")?.readyState >= 2'); await evaluate('document.querySelector("main video").play()', true);
        await wait('document.querySelector("main [role=progressbar]")?.getAttribute("aria-valuenow") === "50"');
        await click('Hoàn thành & bài tiếp'); await wait('document.querySelector("main h2")?.textContent.includes("Nhịp điệu")');
        await screenshot('student-lectures-desktop'); pass('cart payment polling routes to chapters, video plays and lesson completion saves progress');
        await click('Tất cả khóa tự học'); await wait('document.querySelectorAll("main h2").length === 2');
        await screenshot('student-self-study-courses');
        await evaluate(`[...document.querySelectorAll('main button')].filter(button => button.textContent.trim() === 'Mở bài giảng')[1].click()`);
        await wait('document.querySelector("main h1")?.textContent === "Guitar Nâng Cao"');
        await wait('document.querySelector("main [role=progressbar]")?.getAttribute("aria-valuenow") === "0"');
        assert.equal(await evaluate('document.querySelector("main").textContent.includes("Hợp âm đầu tiên")'), false);
        await view(`/student/lectures?course=${courses[0]._id}`); await wait('!!document.querySelector("main video")');
        await wait('!!document.querySelector("section[aria-label=\\\"Tài liệu khóa học\\\"] button[title=\\\"Xem trực tiếp\\\"]")');
        await evaluate('document.querySelector("section[aria-label=\\\"Tài liệu khóa học\\\"] button[title=\\\"Xem trực tiếp\\\"]").click()');
        await wait('!!document.querySelector("[data-material-reader] iframe")');
        assert.equal(await evaluate('document.querySelectorAll("[role=dialog]").length'), 1);
        await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
        assert.equal(await evaluate('document.body.style.overflow'), '');
        pass('multiple self-paced courses have separate lecture trees/progress; the learning room retains view/download materials');
        state.lectureAccessRevoked = true; await evaluate('window.dispatchEvent(new Event("focus"))');
        await wait('document.querySelector("main [role=alert]")?.textContent.includes("không còn quyền xem bài giảng")');
        assert.equal(await evaluate('!!document.querySelector("main video")'), false);
        state.lectureAccessRevoked = false; await click('Tải lại video'); await wait('document.querySelector("main video")?.readyState >= 2');
        pass('an open lecture player stops when course access is revoked and can reload after access is restored');
        await view('/student/orders'); await wait('document.querySelector("tbody")?.textContent.includes("GC12345678901234567890")');
        assert.equal(await evaluate(`!!document.querySelector('main a[href="/activate"]')`), false);
        assert.equal(await evaluate(`[...document.querySelectorAll('main button')].some(button => button.textContent.includes('Gửi lại mã'))`), false);
        state.delayBuyerOrders = true; const previousOrders = state.orderRequests.length; await click('Xóa bộ lọc');
        for (let attempt = 0; attempt < 100 && state.orderRequests.length === previousOrders; attempt++) await pause(20);
        await otherDocumentLogin('test-empty', user);
        await wait('document.querySelector("header")?.textContent.includes("Học viên lớp chưa mua hàng") && document.querySelector("tbody")?.textContent.includes("Bạn chưa có đơn hàng nào")');
        await pause(1400);
        assert.equal(await evaluate('document.querySelector("main").textContent.includes("GC12345678901234567890")'), false);
        assert.equal(await evaluate(`!!document.querySelector('aside a[href="/student/lectures"]')`), false);
        assert.equal(await evaluate(`!!document.querySelector('aside a[href="/student/classes"]')`), true);
        assert.equal(await evaluate(`!!document.querySelector('main a[href="/activate"]')`), false);
        await screenshot('empty-buyer-order-history'); state.delayBuyerOrders = false;
        await otherDocumentLogin('test-student', emptyBuyer);
        await wait('document.querySelector("header")?.textContent.includes("Học viên") && !document.querySelector("header")?.textContent.includes("chưa mua hàng") && document.querySelector("tbody")?.textContent.includes("GC12345678901234567890")');
        pass('switching accounts from another document verifies the real token owner, drops late private responses, clears order history and hides lectures for a class-only buyer; no activation controls appear in history');
        await view('/profile'); await wait('!!document.querySelector("input[name=name]")'); await fill('input[name=name]', 'Học viên mới'); await click('Lưu thay đổi'); await wait('document.body.textContent.includes("Lưu thông tin thành công")');
        assert.equal(await evaluate('JSON.parse(localStorage.getItem("user")).name'), 'Học viên mới'); pass('editable profile and session refresh');
        await view('/student/orders'); await wait('document.body.textContent.includes("Trang 1/2")'); await click('Sau'); await wait('document.body.textContent.includes("Trang 2/2")');
        await evaluate('(() => { const input = document.querySelector("select"); input.value = "pending"; input.dispatchEvent(new Event("change", { bubbles: true })); })()');
        await wait('document.body.textContent.includes("Trang 1/2")');
        for (let attempt = 0; attempt < 100 && state.orderQuery.status !== 'pending'; attempt++) await pause(50);
        assert.equal(state.orderQuery.status, 'pending'); pass('order history pagination and filters');
        await view('/courses/guitar-co-ban'); await wait('document.title === "Guitar Cơ Bản | DAT music center"');
        assert.equal(await evaluate('document.querySelector("link[rel=canonical]").getAttribute("href")'), 'https://dat-music-center.vercel.app/courses/guitar-co-ban'); pass('course slug and dynamic canonical metadata');
        await view('/courses/guitar-co-ban?format=group'); await wait('!!document.querySelector("[role=dialog]")');
        assert.equal(await evaluate('!!document.querySelector("[role=dialog] textarea[required]")'), true);
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await wait('!document.querySelector("[role=dialog]")'); pass('chosen study format is preserved on the course registration page');
        await evaluate('localStorage.setItem("token", "test-admin"); localStorage.setItem("user", JSON.stringify({id:"admin",name:"Admin",email:"admin@example.com",role:"admin"}))');
        await view('/dashboard'); await wait('document.querySelector("[data-stat=students]")?.textContent === "18"');
        assert.equal(await evaluate('document.querySelector("[data-stat=teachers]").textContent'), '4');
        assert.equal(await evaluate('document.querySelector("[data-stat=classes]").textContent'), '8');
        assert.equal(await evaluate('document.querySelector("[data-stat=courses]").textContent'), '5');
        assert.equal(await evaluate('document.querySelector("[data-stat=revenue]").textContent'), '12.900.000đ');
        await wait('document.querySelectorAll(".recharts-surface").length === 3');
        await screenshot('dashboard-admin-desktop');
        await evaluate(`document.querySelector('div[aria-label="Biểu đồ số lượng học viên, giảng viên, lớp học và khóa học"]').scrollIntoView({ block: 'center' })`);
        await screenshot('dashboard-admin-counts'); await evaluate('window.scrollTo(0, 0)');
        await evaluate('document.querySelector("details summary").click()');
        assert.equal(await evaluate(`document.querySelector('table[aria-label="Số liệu doanh thu theo tháng"]').rows.length`), 13);
        await select('select[aria-label="Năm thống kê doanh thu"]', String(dashboardYear - 1));
        await wait('document.querySelector("[data-stat=year-revenue]")?.textContent === "1.000.000đ"');
        assert.equal(await evaluate('document.querySelector("[data-stat=revenue]").textContent'), '12.900.000đ');
        await select('select[aria-label="Năm thống kê doanh thu"]', String(dashboardYear - 2));
        await wait(`document.body.textContent.includes('Chưa có doanh thu trong năm ${dashboardYear - 2}.')`);
        state.dashboardEmpty = true; await click('Cập nhật số liệu'); await wait('document.querySelector("[data-stat=students]")?.textContent === "0"');
        assert.equal(await evaluate('document.querySelector("[data-stat=revenue]").textContent'), '0đ');
        await wait('document.body.textContent.includes("Chưa có lớp học để thống kê.")');
        state.dashboardEmpty = false; state.failDashboard = true; await click('Cập nhật số liệu');
        await wait('document.querySelector("[role=alert]")?.textContent.includes("Không thể tải thống kê thử nghiệm.")');
        assert.equal(await evaluate('document.querySelectorAll("[data-stat]").length'), 0);
        state.failDashboard = false; await click('Thử lại thống kê'); await wait('document.querySelector("[data-stat=students]")?.textContent === "18"');
        const dashboardRequests = state.dashboardRequests.length;
        await evaluate('localStorage.setItem("token", "test-teacher"); localStorage.setItem("user", JSON.stringify({id:"teacher",name:"Giảng viên",role:"teacher"}))');
        await view('/dashboard'); await wait('document.querySelector("main").textContent.includes("Lớp đang dạy")');
        assert.equal(await evaluate('document.querySelectorAll("[data-stat]").length'), 0);
        assert.equal(state.dashboardRequests.length, dashboardRequests);
        await evaluate('localStorage.setItem("token", "test-admin"); localStorage.setItem("user", JSON.stringify({id:"admin",name:"Admin",email:"admin@example.com",role:"admin"}))');
        pass('admin dashboard renders live chart data, changes revenue years, handles zero/error/retry states and stays hidden from teachers');
        await view('/admin/users'); await wait(`!!document.querySelector('section[aria-label="Danh sách Học viên"] article')`);
        for (const [label, name] of [['Học viên', 'Lan Học viên'], ['Giảng viên', 'Minh Giảng viên'], ['Khách', 'Khách mới']]) {
            assert.equal(await evaluate(`document.querySelector('section[aria-label="Danh sách ${label}"]').textContent.includes(${JSON.stringify(name)})`), true);
        }
        assert.equal(await evaluate(`[...document.querySelectorAll('section[aria-label^="Danh sách"]')].every((node, index, nodes) => node.getBoundingClientRect().top === nodes[0].getBoundingClientRect().top)`), true);
        const studentSummary = await evaluate(`document.querySelector('section[aria-label="Danh sách Học viên"] [data-student-learning]').textContent`);
        for (const text of ['Khóa học (2)', 'Guitar Cơ Bản', 'Guitar Nâng Cao', 'Tự học video', 'Đã kích hoạt', 'Chờ duyệt / thanh toán', 'Lớp 1–1 chờ duyệt', 'Lớp tham gia (1)', 'Lớp online buổi tối', 'Sắp bắt đầu']) assert.ok(studentSummary.includes(text), text);
        assert.equal(await evaluate('document.querySelectorAll("[data-student-learning]").length'), 1);
        await screenshot('admin-users-desktop');
        await fill('input[aria-label="Tìm kiếm người dùng"]', '0901234567');
        await wait(`document.querySelectorAll('section article').length === 1 && document.querySelector('section article').textContent.includes('Lan Học viên')`);
        await fill('input[aria-label="Tìm kiếm người dùng"]', 'minh@example.com');
        await wait(`document.querySelectorAll('section article').length === 1 && document.querySelector('section article').textContent.includes('Minh Giảng viên')`);
        await fill('input[aria-label="Tìm kiếm người dùng"]', 'missing@example.com'); await wait('document.querySelectorAll("section article").length === 0');
        await fill('input[aria-label="Tìm kiếm người dùng"]', ''); await wait('document.querySelectorAll("section article").length === 3');
        await evaluate(`document.querySelector('button[aria-label="Sửa người dùng Khách mới"]').click()`); await wait('!!document.querySelector("[role=dialog] input")');
        await fill('[role=dialog] input', 'Khách cập nhật'); await click('Lưu thay đổi'); await wait('!document.querySelector("[role=dialog]") && document.querySelector("main").textContent.includes("Khách cập nhật")');
        pass('admin users show each students courses, formats, activation/pending states, joined classes and requested classes while preserving search and account editing');
        await view('/admin/courses'); await wait('document.querySelectorAll("tbody tr").length === 2');
        await fill('input[aria-label="Tìm kiếm khóa học"]', 'nâng cao'); await wait('document.querySelector("tbody")?.textContent.includes("Guitar Nâng Cao") && !document.querySelector("tbody")?.textContent.includes("Guitar Cơ Bản")');
        await select('select[aria-label="Lọc theo danh mục"]', category._id); await wait('document.body.textContent.includes("Không tìm thấy khóa học phù hợp.")');
        await fill('input[aria-label="Tìm kiếm khóa học"]', ''); await wait('document.querySelector("tbody")?.textContent.includes("Guitar Cơ Bản")');
        assert.equal(await evaluate('document.querySelector("tbody").textContent.includes("Guitar Nâng Cao")'), false);
        await screenshot('admin-courses-filtered'); await click('Xóa bộ lọc'); await wait('document.querySelectorAll("tbody tr").length === 2');
        await view('/admin/categories'); await wait('location.pathname === "/admin/courses" && location.search === "?view=categories" && document.body.textContent.includes("Guitar Điện")');
        await click('Thêm danh mục'); await wait('!!document.querySelector("[role=dialog]")'); await fill('input[aria-label="Tên danh mục"]', 'Ukulele'); await click('Tạo danh mục');
        await wait('document.body.textContent.includes("Thêm danh mục thành công.")');
        await evaluate(`document.querySelector('nav[aria-label="Quản lý khóa học và danh mục"] a[href="/admin/courses"]').click()`);
        await wait(`!!document.querySelector('button[aria-label="Sửa khóa học Guitar Cơ Bản"]')`);
        await evaluate(`document.querySelector('button[aria-label="Sửa khóa học Guitar Cơ Bản"]').click()`); await wait('!!document.querySelector("[role=dialog] select")');
        const courseCategorySelector = '[role=dialog] select[aria-label="Danh mục khóa học"]';
        await wait(`[...document.querySelectorAll(${JSON.stringify(courseCategorySelector + ' option')})].some(option => option.textContent === 'Ukulele')`);
        await select(courseCategorySelector, categories.at(-1)._id); await click('Lưu'); await wait('document.body.textContent.includes("Cập nhật khóa học thành công.")');
        assert.equal(courses[0].category.name, 'Ukulele');
        pass('course management combines search/category filters and category CRUD, with new categories available in course editing');
        await view('/admin/lectures'); await wait(`!!document.querySelector('select[aria-label="Chọn khóa học tự học"] option[value="${courses[0]._id}"]')`);
        await select('select[aria-label="Chọn khóa học tự học"]', courses[0]._id); await wait('!!document.querySelector("[data-chapter-id]")');
        await click('Thêm chương'); await fill('input[name=title]', 'Chương thử nghiệm'); await click('Lưu'); await wait('!document.querySelector("[role=dialog]") && document.querySelectorAll("[data-chapter-id]").length === 2');
        await clickLabel('Đổi tên chương: Chương thử nghiệm'); await fill('input[name=title]', 'Chương 2: Thực hành'); await click('Lưu'); await wait('!document.querySelector("[role=dialog]")');
        await clickLabel('Thêm video vào: Chương 2: Thực hành'); await fill('input[name=title]', 'Thực hành hợp âm'); await setLectureFile(); await click('Tải video lên');
        await wait('!document.querySelector("[role=dialog]") && document.body.textContent.includes("Thực hành hợp âm")');
        const uploadedLesson = state.lectureOutlines.get(courses[0]._id).chapters.flatMap(chapter => chapter.lessons).find(lesson => lesson.title === 'Thực hành hợp âm'); assert.ok(uploadedLesson);
        await screenshot('admin-lectures-desktop');
        await clickLabel('Xem bài giảng: Thực hành hợp âm'); await wait('document.querySelector("[role=dialog] video")?.readyState >= 2'); await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
        await clickLabel('Thay video: Thực hành hợp âm'); await setLectureFile(); await click('Tải video lên'); await wait('!document.querySelector("[role=dialog]")');
        await clickLabel('Sửa bài giảng: Thực hành hợp âm'); await fill('input[name=title]', 'Hợp âm thực hành'); await select('select[name=chapterId]', lectureChapters[0]); await click('Lưu'); await wait('!document.querySelector("[role=dialog]")');
        await clickLabel('Đưa bài giảng lên: Hợp âm thực hành'); await wait(`document.querySelector('[data-chapter-id="${lectureChapters[0]}"] [data-lesson-id]:nth-of-type(3)')?.getAttribute('data-lesson-id') === ${JSON.stringify(uploadedLesson._id)}`);
        assert.equal(state.lectureOutlines.get(courses[0]._id).chapters.flatMap(chapter => chapter.lessons).find(lesson => lesson.title === 'Hợp âm thực hành')._id, uploadedLesson._id);
        await evaluate('window.confirm = () => true'); await clickLabel('Xóa bài giảng: Hợp âm thực hành'); await wait('!document.body.textContent.includes("Hợp âm thực hành")');
        await clickLabel('Xóa chương: Chương 2: Thực hành'); await wait('document.querySelectorAll("[data-chapter-id]").length === 1');
        pass('admin chooses a self-study course, creates/renames chapters, uploads/previews/replaces/moves/reorders/deletes lecture videos');
        await view('/consultations'); await wait('!!document.querySelector("button[aria-pressed=true]")');
        for (const [label, owner] of [['Khách', guestThread.owner], ['Học viên', 'student'], ['Giảng viên', 'teacher']]) {
            await evaluate(`document.querySelector('button[aria-label="Nhóm ${label}"]').click()`);
            const thread = threads.find(item => item.owner === owner);
            await wait(`!!document.querySelector('button[aria-label=' + JSON.stringify('Mở hội thoại với ' + ${JSON.stringify(thread.name)}) + ']')`);
            await evaluate(`document.querySelector('button[aria-label=' + JSON.stringify('Mở hội thoại với ' + ${JSON.stringify(thread.name)}) + ']').click()`);
            await wait('!!document.querySelector("textarea:not(:disabled)")');
            await sendChat(`Phản hồi cho nhóm ${label}.`);
            assert.equal(thread.messages.at(-1).authorType, 'admin');
        }
        await screenshot('chat-admin-desktop'); pass('admin inbox separates guests, enrolled students and teachers and replies in every group');
        assert.equal(await evaluate(`!!document.querySelector('aside nav a[href="/course-consultations"]')`), false);
        await view(`/course-consultations?enrollment=${enrollmentIds[0]}`);
        await wait(`location.pathname === '/consultations' && new URLSearchParams(location.search).get('view') === 'classes' && !!document.querySelector('input[placeholder="Nhập tin nhắn..."]')`);
        await fill('input[placeholder="Nhập tin nhắn..."]', 'Admin tư vấn và xếp lớp tại mục Tin nhắn.'); await click('Gửi');
        await wait('document.body.textContent.includes("Admin tư vấn và xếp lớp tại mục Tin nhắn.")');
        await wait('!![...document.querySelectorAll("button")].find(item => item.textContent === "Gửi" && !item.disabled)');
        const classOptions = await evaluate(`[...document.querySelector('select[aria-label="Xếp lớp online"]').options].map(option => option.textContent)`);
        assert.equal(classOptions.length, 2); assert.ok(classOptions[1].includes('Lớp online buổi tối'));
        await select('select[aria-label="Xếp lớp online"]', onlineClass._id); await click('Xác nhận xếp lớp');
        await wait('document.body.textContent.includes("Đã xếp lớp.")'); assert.equal(advising.status, 'assigned');
        await screenshot('admin-messages-advising');
        await select('select[aria-label="Trạng thái tư vấn"]', 'new'); await wait('document.body.textContent.includes("Không tìm thấy yêu cầu phù hợp.")');
        await select('select[aria-label="Trạng thái tư vấn"]', 'assigned'); await wait(`!!document.querySelector('button[aria-label^="Mở tư vấn"]')`);
        pass('course advising and class assignment run inside Messages; old links preserve enrollment, and full/offline/unstaffed classes are excluded');
        await view('/admin/coupons'); await wait('document.body.textContent.includes("TEST20")'); await click('Thêm mã giảm giá');
        await fill('.fixed.inset-0.z-50 form input', 'NEWUSER'); await click('Lưu mã giảm giá'); await wait('document.body.textContent.includes("Lưu mã giảm giá thành công")');
        assert.equal(state.coupons.length, 2); pass('admin coupon creation');
        state.liveMonthly = true; onlineClass.students.push(user.id);
        await view('/admin/tuition'); await wait('document.body.textContent.includes("Quản lý học phí tháng")');
        await click('Tạo thông báo học phí'); await wait('!!document.querySelector("[role=dialog]")');
        await wait(`[...document.querySelector('select[aria-label="Lớp tạo học phí"]').options].some(option => option.value === ${JSON.stringify(onlineClass._id)})`);
        await select('select[aria-label="Lớp tạo học phí"]', onlineClass._id);
        await fill('input[aria-label="Số tiền học phí"]', '100000'); await fill('input[aria-label="Hạn nộp học phí"]', '2000-01-01');
        await click('Tạo thông báo'); await wait('!document.querySelector("[role=dialog]") && document.body.textContent.includes("Đã tạo 1 thông báo học phí")');
        assert.equal(state.fees.length, 1);
        await wait(`document.querySelector('section[aria-label="Danh sách học phí"]')?.textContent.includes('Quá hạn')`);
        await screenshot('admin-monthly-fees-desktop');
        await click('Tạo thông báo học phí'); await wait('!!document.querySelector("[role=dialog]")'); await click('Tạo thông báo');
        await wait('!document.querySelector("[role=dialog]") && document.body.textContent.includes("1 thông báo đã có")'); assert.equal(state.fees.length, 1);
        await select('select[aria-label="Trạng thái học phí"]', 'paid'); await wait(`document.querySelector('section[aria-label="Danh sách học phí"]')?.textContent.includes('Không có học phí phù hợp.')`);
        await evaluate(`localStorage.setItem('token', 'test-student'); localStorage.setItem('user', JSON.stringify(${JSON.stringify(user)}))`);
        await view('/student/classes'); await wait('document.body.textContent.includes("Học phí quá hạn, quyền vào học đang tạm dừng.")');
        assert.equal(await evaluate(`[...document.querySelectorAll('main a')].some(link => link.textContent.trim() === 'Vào phòng học')`), false);
        await view('/student/tuition'); await wait('document.body.textContent.includes("Học phí hàng tháng") && !![...document.querySelectorAll("button")].find(button => button.textContent === "Thanh toán học phí QR")');
        await click('Thanh toán học phí QR'); await wait('document.body.textContent.includes("Đang chờ xác nhận tự động")');
        assert.equal(state.feeOrders.size, 1); assert.equal(state.fees[0].status, 'pending');
        await screenshot('student-monthly-fee-qr');
        await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await screenshot('student-monthly-fee-qr-mobile');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        state.fees[0].status = 'paid'; state.fees[0].paidAt = new Date().toISOString(); state.feeOrders.get(state.fees[0]._id).status = 'paid';
        await wait('document.querySelector("[role=dialog]")?.textContent.includes("Đã xác nhận thanh toán")');
        assert.equal(await evaluate('document.querySelector("[role=dialog]").textContent.includes("không cần nhập mã khóa học")'), true);
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await wait('!document.querySelector("[role=dialog]")');
        await screenshot('student-monthly-fees-mobile');
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await view('/student/classes'); await wait(`[...document.querySelectorAll('main a')].some(link => link.textContent.trim() === 'Vào phòng học')`);
        const groupMenus = {
            self: ['/dashboard', '/student/lectures', '/student/materials', '/student/orders', '/consultations', '/profile'],
            live: ['/dashboard', '/student/classes', '/student/materials', '/student/orders', '/student/assignments', '/student/tuition', '/consultations'],
            both: ['/dashboard', '/student/classes', '/student/lectures', '/student/materials', '/student/orders', '/student/assignments', '/student/tuition', '/consultations', '/profile'],
        };
        for (const [group, expected] of Object.entries(groupMenus)) {
            state.studentGroup = group; await view('/dashboard');
            await wait(`document.querySelectorAll('aside nav a').length === ${expected.length}`);
            assert.deepEqual(await evaluate(`[...document.querySelectorAll('aside nav a')].map(link => link.getAttribute('href'))`), expected);
            assert.equal(await evaluate(`!!document.querySelector('main a[href="/student/online"]')`), false);
            assert.equal(await evaluate(`!!document.querySelector('main a[href="/student/courses"]')`), false);
            await screenshot(`student-menu-${group}-desktop`);
            await evaluate(`document.querySelector('button[aria-label="Mở menu tài khoản"]').click()`);
            await wait(`!!document.querySelector('nav[aria-label="Liên kết tài khoản"]')`);
            const account = await evaluate(`[...document.querySelectorAll('nav[aria-label="Liên kết tài khoản"] a')].map(link => link.getAttribute('href'))`);
            assert.deepEqual(account, expected.includes('/profile') ? expected : [...expected, '/profile']);
            if (group === 'self') {
                for (const denied of ['/student/classes', '/student/assignments', '/student/tuition']) { await view(denied); await wait('location.pathname === "/dashboard"'); }
            } else if (group === 'live') {
                await view('/student/lectures'); await wait('location.pathname === "/dashboard"');
            }
        }
        state.studentGroup = 'live'; await view('/student/courses'); await wait('location.pathname === "/student/classes" && document.body.textContent.includes("18:00")');
        await screenshot('student-live-schedule-desktop'); await click('Danh sách lớp'); await wait('document.querySelector("main").textContent.includes("Chiều thứ Bảy")');
        assert.equal(await evaluate(`document.querySelector('section[aria-label="Đăng ký đang chờ xếp lớp"] a').getAttribute('href')`), '/consultations');
        await fill('input[aria-label="Tìm lớp học của tôi"]', 'minh giang vien'); await wait('document.querySelector("main").textContent.includes("Lớp online buổi tối")');
        await fill('input[aria-label="Tìm lớp học của tôi"]', 'no matching class'); await wait('document.querySelector("main").textContent.includes("Không tìm thấy lớp phù hợp.")');
        state.failMyClasses = true; await view('/student/classes'); await wait('document.querySelector("[role=alert]")?.textContent.includes("Không thể tải lịch học thử nghiệm.")');
        state.failMyClasses = false; await click('Tải lại lịch học'); await wait('document.querySelector("main").textContent.includes("18:00")');
        await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true); await screenshot('student-live-schedule-mobile');
        await click('Danh sách lớp'); assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true); await screenshot('student-live-classes-mobile');
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await view('/student/online'); await wait('location.pathname === "/activate"');
        await view(`/student/online?enrollment=${enrollmentIds[0]}`); await wait(`location.pathname === '/student/orders' && location.search.includes('${enrollmentIds[0]}')`);
        state.studentGroup = null;
        pass('self-study/live/mixed menus and account links match their groups; excluded routes redirect, old online page is removed and weekly classes show schedules/rooms/pending requests on mobile');
        await evaluate('localStorage.setItem("token", "test-admin"); localStorage.setItem("user", JSON.stringify({id:"admin",name:"Admin",role:"admin"}))');
        await view('/admin/tuition'); await wait(`document.querySelector('section[aria-label="Danh sách học phí"]')?.textContent.includes('Đã nộp')`);
        assert.equal(await evaluate(`document.querySelector('section[aria-label="Thống kê học phí theo lớp"] tbody').rows[0].cells[3].textContent`), '1');
        pass('monthly tuition UI creates notices without duplicates, locks overdue live learning, confirms QR by polling, restores access and updates class payment statistics');
        await view('/admin/classes'); await wait('document.querySelectorAll("tbody tr").length === 4');
        await fill('input[aria-label="Tìm kiếm lớp học"]', '  LOP ONLINE BUOI TOI  ');
        await wait('document.querySelector("tbody")?.textContent.includes("Lớp online buổi tối") && document.querySelectorAll("tbody tr").length === 1');
        await fill('input[aria-label="Tìm kiếm lớp học"]', 'Guitar Nâng Cao'); await wait('document.querySelector("tbody")?.textContent.includes("Lớp offline") && document.querySelectorAll("tbody tr").length === 1');
        await fill('input[aria-label="Tìm kiếm lớp học"]', 'minh giang vien'); await wait('document.querySelectorAll("tbody tr").length === 3');
        await screenshot('admin-classes-search');
        await fill('input[aria-label="Tìm kiếm lớp học"]', '.*'); await wait('document.body.textContent.includes("Không tìm thấy lớp học phù hợp.")');
        await click('Tạo lớp'); await wait('!!document.querySelector("[role=dialog]")');
        await wait(`[...document.querySelectorAll('[role=dialog] option')].some(option => option.textContent === 'Guitar Nâng Cao')`);
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await wait('!document.querySelector("[role=dialog]")');
        state.failClasses = true; await view('/admin/classes'); await wait('document.querySelector("[role=alert]")?.textContent.includes("Không thể tải lớp học thử nghiệm.")');
        state.failClasses = false; await click('Tải lại lớp học'); await wait('document.querySelectorAll("tbody tr").length === 4');
        await fill('input[aria-label="Tìm kiếm lớp học"]', '   '); await wait('document.querySelectorAll("tbody tr").length === 4'); await click('Xóa tìm kiếm');
        pass('class search matches unaccented names, courses and teachers, keeps creation options, and recovers from loading errors');
        await view('/admin/materials'); await wait('document.querySelectorAll("tbody tr").length === 3');
        for (const query of ['hop am', '.[v1]', 'VÒNG HÒA THANH']) {
            await fill('input[aria-label="Tìm kiếm tài liệu"]', query); await wait('document.querySelectorAll("tbody tr").length === 1 && document.querySelector("tbody")?.textContent.includes("Hợp âm cơ bản")');
        }
        await fill('input[aria-label="Tìm kiếm tài liệu"]', 'minh giang vien'); await wait('document.querySelectorAll("tbody tr").length === 2');
        await select('select[aria-label="Phân loại tài liệu"]', 'sheet_nhac');
        await wait('document.querySelectorAll("tbody tr").length === 1 && document.querySelector("tbody")?.textContent.includes("Sheet nhạc Đệm hát")');
        assert.equal(await evaluate(`[...document.querySelector('select[aria-label="Phân loại tài liệu"]').options].length`), 7);
        assert.equal(await evaluate(`(() => { const search = document.querySelector('input[aria-label="Tìm kiếm tài liệu"]').getBoundingClientRect(); const filter = document.querySelector('select[aria-label="Phân loại tài liệu"]').getBoundingClientRect(); return filter.left > search.right && Math.abs(filter.top - search.top) < 2; })()`), true);
        await screenshot('admin-materials-search');
        await select('select[aria-label="Phân loại tài liệu"]', 'file_nhac'); await wait('document.body.textContent.includes("Không tìm thấy tài liệu phù hợp.")');
        await click('Xóa bộ lọc'); await wait('document.querySelectorAll("tbody tr").length === 3');
        await fill('input[aria-label="Tìm kiếm tài liệu"]', 'Guitar Nâng Cao'); await wait('document.querySelectorAll("tbody tr").length === 1 && document.querySelector("tbody")?.textContent.includes("Backing Track Blues")');
        await fill('input[aria-label="Tìm kiếm tài liệu"]', '.*'); await wait('document.body.textContent.includes("Không tìm thấy tài liệu phù hợp.")');
        await click('Xóa bộ lọc'); await wait('document.querySelectorAll("tbody tr").length === 3');
        state.failMaterials = true; await view('/admin/materials'); await wait('document.querySelector("[role=alert]")?.textContent.includes("Không thể tải tài liệu thử nghiệm.")');
        state.failMaterials = false; await click('Tải lại tài liệu'); await wait('document.querySelectorAll("tbody tr").length === 3');
        await evaluate('localStorage.setItem("token", "test-teacher"); localStorage.setItem("user", JSON.stringify({id:"teacher",name:"Giảng viên",role:"teacher"}))');
        await view('/teacher/materials'); await wait('document.querySelectorAll("tbody tr").length === 3');
        await evaluate('document.querySelector("button[title=\\\"Xem trực tiếp\\\"]").click()');
        await wait('!!document.querySelector("[data-material-reader] iframe")'); await closeTopModal();
        await wait('!document.querySelector("[role=dialog]")');
        await fill('input[aria-label="Tìm kiếm tài liệu"]', '.[v1]'); await wait('document.querySelectorAll("tbody tr").length === 1 && document.querySelector("tbody")?.textContent.includes("Hợp âm cơ bản")');
        await select('select[aria-label="Phân loại tài liệu"]', 'sheet_nhac'); await wait('document.body.textContent.includes("Không tìm thấy tài liệu phù hợp.")');
        await click('Xóa bộ lọc'); await wait('document.querySelectorAll("tbody tr").length === 3');
        pass('admin and teacher material category filters combine with search, show empty categories and reset together');
        await evaluate(`localStorage.setItem('token', 'test-student'); localStorage.setItem('user', JSON.stringify(${JSON.stringify(user)}))`);
        await view('/student/materials'); await wait('document.querySelectorAll("main h3").length === 3');
        await fill('input[aria-label="Tìm kiếm tài liệu"]', 'hop am'); await wait('document.querySelectorAll("main h3").length === 1');
        await click('Sheet nhạc'); await wait('document.body.textContent.includes("Không tìm thấy tài liệu phù hợp trong danh mục này.")');
        await click('Xóa tìm kiếm'); await wait('document.querySelectorAll("main h3").length === 1 && document.querySelector("main h3").textContent === "Sheet nhạc Đệm hát"');
        await click('Tất cả'); await wait('document.querySelectorAll("main h3").length === 3');
        pass('material search handles file names, descriptions, courses and uploaders for admin/teacher and combines with student category filters');
        const preview = async title => {
            await evaluate(`document.querySelector(${JSON.stringify(`button[aria-label="Xem trực tiếp: ${title}"]`)}).click()`);
            await wait('!!document.querySelector("[data-material-reader]") && !document.querySelector("[data-material-reader] [role=status]")');
        };
        await preview('Hợp âm cơ bản'); await wait('!!document.querySelector("[data-material-reader] iframe[src^=\\\"blob:\\\"]")');
        await pause(600); await screenshot('material-pdf-desktop');
        const downloadsBefore = state.materialDownloads || 0;
        await evaluate('document.querySelector("[data-material-reader] button[title=\\\"Tải xuống\\\"]").click()');
        for (let attempt = 0; attempt < 100 && (state.materialDownloads || 0) === downloadsBefore; attempt++) await pause(50);
        assert.equal(state.materialDownloads, downloadsBefore + 1);
        let downloaded;
        for (let attempt = 0; attempt < 100; attempt++) { try { downloaded = await fs.readFile(path.join(downloadPath, 'chords.[v1].pdf')); break; } catch { await pause(50); } }
        assert.deepEqual(downloaded, materialPdf());
        await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
        await preview('Sheet nhạc Đệm hát'); await wait('!!document.querySelector("[data-material-reader] img")?.naturalWidth');
        await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
        await preview('Backing Track Blues'); await wait('document.querySelector("[data-material-reader] audio")?.readyState >= 1');
        assert.equal(await evaluate('document.querySelector("[data-material-reader] audio").controls'), true);
        await screenshot('material-audio-desktop'); await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
        state.previewKind = 'video'; await preview('Hợp âm cơ bản');
        await wait('document.querySelector("[data-material-reader] [role=alert]")?.textContent.includes("Trình duyệt chưa hỗ trợ")');
        assert.equal(await evaluate('document.querySelector("[data-material-reader] button[title=\\\"Tải xuống\\\"]").disabled'), false);
        await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
        state.previewKind = 'unsupported'; await preview('Hợp âm cơ bản');
        await wait('document.querySelector("[data-material-reader] [role=alert]")?.textContent.includes("Định dạng này")');
        assert.equal(await evaluate('!!document.querySelector("[data-material-reader] iframe")'), false);
        await closeTopModal(); await wait('!document.querySelector("[role=dialog]")'); state.previewKind = null;
        await preview('Hợp âm cơ bản'); await wait('!!document.querySelector("[data-material-reader] iframe")');
        state.previewDenied = true; await evaluate('window.dispatchEvent(new Event("focus"))');
        await wait('document.querySelector("[data-material-reader] [role=alert]")?.textContent.includes("Học phí đã quá hạn")');
        assert.equal(await evaluate('!!document.querySelector("[data-material-reader] iframe")'), false);
        assert.equal(await evaluate('document.querySelector("[data-material-reader] button[title=\\\"Tải xuống\\\"]").disabled'), true);
        assert.equal(await evaluate('document.querySelector("[data-material-reader] a").getAttribute("href")'), '/student/tuition');
        await closeTopModal(); await wait('!document.querySelector("[role=dialog]")'); state.previewDenied = false;
        await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await preview('Hợp âm cơ bản'); await wait('!!document.querySelector("[data-material-reader] iframe")');
        assert.equal(await evaluate('(() => { const rect = document.querySelector("[role=dialog]").getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight; })()'), true);
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        await pause(1000); await screenshot('material-pdf-mobile'); await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
        pass('materials render PDF/images/audio, download original bytes, show codec fallbacks, revoke overdue access and fit mobile');
        await view(`/student/lectures?course=${courses[0]._id}`); await wait('document.querySelector("main video")?.readyState >= 2');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        await screenshot('student-lectures-mobile');
        await evaluate('localStorage.setItem("token", "test-admin"); localStorage.setItem("user", JSON.stringify({id:"admin",name:"Admin",role:"admin"}))');
        await view(`/admin/lectures?course=${courses[0]._id}`); await wait('!!document.querySelector("[data-chapter-id]")');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        await screenshot('admin-lectures-mobile'); await click('Thêm chương'); await wait('!!document.querySelector("[role=dialog]")');
        assert.equal(await evaluate('(() => { const rect = document.querySelector("[role=dialog]").getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth; })()'), true);
        await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
        pass('admin lecture folders and student video learning fit mobile screens');
        await evaluate('localStorage.setItem("token", "test-admin"); localStorage.setItem("user", JSON.stringify({id:"admin",name:"Admin",role:"admin"}))');
        await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        for (const route of ['/admin/classes', '/admin/materials']) {
            await view(route); await wait('!!document.querySelector("tbody")');
            const selector = route.includes('classes') ? 'input[aria-label="Tìm kiếm lớp học"]' : 'input[aria-label="Tìm kiếm tài liệu"]';
            assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
            assert.equal(await evaluate(`(() => { const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth; })()`), true);
            await screenshot(route.includes('classes') ? 'admin-classes-search-mobile' : 'admin-materials-search-mobile');
        }
        pass('class and material search controls fit mobile screens');
        await view('/admin/users'); await wait('document.querySelectorAll("section article").length === 3');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        assert.equal(await evaluate(`[...document.querySelectorAll('section[aria-label^="Danh sách"]')].every((node, index, nodes) => !index || node.getBoundingClientRect().top > nodes[index - 1].getBoundingClientRect().top)`), true);
        await screenshot('admin-users-mobile');
        await evaluate('document.querySelector("[data-student-learning]").scrollIntoView({block:"center"})');
        assert.equal(await evaluate('(() => { const rect = document.querySelector("[data-student-learning]").getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth; })()'), true);
        await screenshot('admin-user-learning-mobile');
        await view('/admin/courses'); await wait('document.querySelectorAll("tbody tr").length === 2');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        await screenshot('admin-courses-mobile');
        await view(`/consultations?view=classes&enrollment=${enrollmentIds[0]}`); await wait('!!document.querySelector("input[placeholder]") && document.body.textContent.includes("Đã xếp lớp.")');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        await screenshot('admin-advising-mobile'); pass('user columns stack on mobile and course/advising management stay within the viewport');
        await view('/consultations'); await wait(`!!document.querySelector('button[aria-label="Nhóm Khách"]')`);
        await wait(`[...document.querySelectorAll('aside button')].some(item => item.textContent.includes('Khách thử nghiệm'))`);
        await evaluate(`[...document.querySelectorAll('aside button')].find(item => item.textContent.includes('Khách thử nghiệm')).click()`);
        await wait('!!document.querySelector("textarea:not(:disabled)")');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        await screenshot('chat-admin-mobile');
        assert.equal(await evaluate(`document.querySelector('button[aria-label="Gửi tin nhắn"]').getBoundingClientRect().bottom <= innerHeight`), true);
        await evaluate(`document.querySelector('button[aria-label="Quay lại hộp thư"]').click()`);
        await wait(`document.querySelector('button[aria-label="Nhóm Khách"]').getBoundingClientRect().width > 0`); pass('mobile inbox opens conversations and returns to its three groups without horizontal overflow');
        await view('/dashboard'); await wait(`!!document.querySelector('button[aria-label="Mở menu tài khoản"]')`);
        await wait('document.querySelector("[data-stat=students]")?.textContent === "18" && document.querySelectorAll(".recharts-surface").length === 3');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
        await screenshot('dashboard-admin-mobile');
        await evaluate(`document.querySelector('div[aria-label="Biểu đồ doanh thu 12 tháng năm ${dashboardYear}"]').scrollIntoView({ block: 'center' })`);
        await screenshot('dashboard-admin-revenue-mobile'); await evaluate('window.scrollTo(0, 0)');
        await evaluate(`document.querySelector('button[aria-label="Mở menu điều hướng"]').click()`);
        await wait('!!document.querySelector("aside:not([inert])")');
        await screenshot('dashboard-mobile');
        await evaluate(`document.querySelector('button[aria-label="Đóng menu"]').click()`);
        await wait('!!document.querySelector("aside[inert]")'); pass('mobile dashboard navigation opens and closes without squeezing content');
        await evaluate('window.__cartFixture.removeItem("guitar-center-cart")');
        await view('/courses'); await wait('document.body.textContent.includes("Guitar Cơ Bản")');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true); pass('mobile course layout');
        await screenshot('courses-mobile'); await click('Thêm vào giỏ hàng'); await wait('!!document.querySelector("[role=dialog]")'); await pause(200);
        assert.equal(await evaluate('(() => { const r = document.querySelector("[role=dialog]").getBoundingClientRect(); return r.left >= 8 && r.top >= 8 && r.bottom <= innerHeight - 8 && r.right <= innerWidth - 8; })()'), true);
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        assert.equal(await evaluate('document.querySelector("[role=dialog]").contains(document.activeElement)'), true);
        await screenshot('course-dialog-mobile'); pass('mobile dialog fits the viewport and keeps keyboard focus');
        await closeTopModal();
        // Exercise guest sheet checkout in the redesigned public flow.
        await evaluate('localStorage.removeItem("token"); localStorage.removeItem("user"); localStorage.removeItem("chat-guest")');
        await view('/tabs'); await wait('document.body.textContent.includes("Mua ngay bằng QR")');
        await click('Mua ngay bằng QR'); await wait('!!document.querySelector("[role=dialog]")');
        const fillLabel = async (label, value) => {
            const id = await evaluate(`([...document.querySelectorAll('input')].find(input => [...input.labels].some(item => item.textContent === ${JSON.stringify(label)})))?.id`);
            assert.ok(id, label); await fill(`[id=${JSON.stringify(id)}]`, value);
        };
        await fillLabel('Email nhận tài liệu', 'guest-buyer@example.com');
        await fillLabel('Nhập lại email', 'guest-buyer@example.com');
        await click('Tiếp tục thanh toán QR'); await wait('location.pathname.includes("/tabs/orders/") && document.body.textContent.includes("GT12345678901234567890")');
        assert.equal(await evaluate('localStorage.getItem("token")'), null);
        tabOrders[0].status = 'paid'; tabOrders[0].emailSentAt = new Date().toISOString();
        await wait('document.body.textContent.includes("Đã xác nhận thanh toán")');
        await click('Gửi lại tài liệu qua email'); await wait('document.body.textContent.includes("Đã tiếp nhận yêu cầu gửi lại tài liệu.")');
        pass('guest tab checkout preserves email confirmation, QR polling, delivery status and email resend without login');

        // Course covers: browser validation, preview, real multipart upload,
        // unchanged-image updates, replacement and legacy-course backfill.
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await view('/login'); await fill('input[name=email]', 'admin@example.com'); await fill('input[name=password]', 'secret123'); await click('Đăng nhập');
        await wait('location.pathname === "/admin/users"'); await view('/admin/courses');
        await wait('document.querySelectorAll("tbody tr").length === 2');
        await click('Thêm khóa học'); await wait('!!document.querySelector("input[name=courseImage]")');
        await fill('input[name=title]', 'Khóa kiểm tra ảnh'); await click('Tạo');
        assert.equal(await evaluate('document.querySelector("input[name=courseImage]").validity.valueMissing'), true);
        assert.equal(state.createdCourse, undefined);
        const setCourseImage = async () => {
            const { root: node } = await send('DOM.getDocument');
            const { nodeId } = await send('DOM.querySelector', { nodeId: node.nodeId, selector: 'input[name=courseImage]' });
            await send('DOM.setFileInputFiles', { nodeId, files: [path.join(root, 'frontend/public/media/guitar-study.jpg')] });
            await wait('document.querySelector("[role=dialog] img[src^=blob]")?.naturalWidth > 0');
        };
        await setCourseImage(); await screenshot('admin-course-image-upload');
        await click('Tạo'); await wait('!document.querySelector("[role=dialog]") && document.body.textContent.includes("Thêm khóa học thành công.")');
        assert.ok(state.createdCourse?.image); assert.equal(state.courseUploads.length, 1);
        assert.deepEqual(state.createdCourse.onlineFormats, ['self_paced', 'one_to_one', 'group']);
        await clickLabel('Sửa khóa học Khóa kiểm tra ảnh'); await click('Lưu');
        await wait('!document.querySelector("[role=dialog]")'); assert.equal(state.courseUploads.length, 1, 'editing text must keep the existing cover');
        const previousImage = state.createdCourse.image;
        await clickLabel('Sửa khóa học Khóa kiểm tra ảnh'); await setCourseImage(); await click('Lưu');
        await wait('!document.querySelector("[role=dialog]")'); assert.equal(state.courseUploads.length, 2);
        assert.notEqual(state.createdCourse.image, previousImage); assert.equal(courseImages.has(previousImage), false);
        await view('/courses'); await wait('document.querySelectorAll("main img[alt^=Ảnh]").length === 3');
        await wait('[...document.querySelectorAll("main img[alt^=Ảnh]")].every(img => img.complete && img.naturalWidth > 0)');
        const displayedImages = await evaluate('[...document.querySelectorAll("main img[alt^=Ảnh]")].map(img => img.getAttribute("src"))');
        assert.deepEqual(new Set(displayedImages), new Set(courses.map(course => course.image)));
        await screenshot('course-covers-desktop');
        await view('/courses/khoa-kiem-tra-anh'); await wait('document.querySelector("main img[alt^=Ảnh]")?.naturalWidth > 0');
        assert.equal(await evaluate('document.querySelector("main img[alt^=Ảnh]").getAttribute("src")'), state.createdCourse.image);
        const savedImage = courses[0].image; courses[0].image = '/uploads/course-images/missing.png';
        await view('/courses'); await wait('document.querySelector("main").textContent.includes("Chưa có ảnh khóa học")');
        courses[0].image = savedImage;
        courses[1].image = '';
        await view('/admin/courses'); await wait('document.querySelectorAll("tbody tr").length === 3');
        await clickLabel('Sửa khóa học Guitar Nâng Cao');
        assert.equal(await evaluate('document.querySelector("input[name=courseImage]").required'), true);
        await setCourseImage(); await click('Lưu'); await wait('!document.querySelector("[role=dialog]")');
        assert.ok(courses[1].image);
        await evaluate('window.confirm = () => true'); await clickLabel('Xóa khóa học Khóa kiểm tra ảnh');
        await wait('document.querySelectorAll("tbody tr").length === 2');
        for (const width of [390, 320]) {
            await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
            await view('/courses'); await wait('document.querySelectorAll("main img[alt^=Ảnh]").length === 2');
            assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
            await screenshot(`course-covers-${width}`);
            await view('/admin/courses'); await wait('document.querySelectorAll("tbody tr").length === 2'); await click('Thêm khóa học');
            await setCourseImage();
            assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
            assert.equal(await evaluate('(() => { const r=document.querySelector("[role=dialog]").getBoundingClientRect(); return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight; })()'), true);
            await screenshot(`admin-course-image-upload-${width}`); await closeTopModal(); await wait('!document.querySelector("[role=dialog]")');
        }
        pass('course covers require an upload, preview before saving, persist through edits, replace correctly, backfill legacy courses and render on public/mobile pages');

        // About us: content management, gallery and curated instructor profiles.
        const aboutReady = () => wait("[...document.querySelectorAll(\"button\")].some(button => button.textContent.trim() === \"Tải lại\" && !button.disabled)");
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await view('/about'); await wait('!!document.querySelector("main h1")');
        assert.equal(await evaluate('document.querySelectorAll("[data-about-instructor]").length'), 0);
        assert.equal(await evaluate('document.querySelector("main").textContent.includes("Ảnh trung tâm đang được cập nhật")'), true);
        state.failAbout = true; await view('/about'); await wait('document.body.textContent.includes("Không thể tải giới thiệu thử nghiệm.")');
        state.failAbout = false; await click('Tải lại giới thiệu'); await wait('document.body.textContent.includes("Một nơi để bắt đầu.")');
        const aboutPortrait = Buffer.from(await evaluate(`(() => {
            const canvas=document.createElement('canvas');canvas.width=400;canvas.height=500;
            const ctx=canvas.getContext('2d');ctx.fillStyle='#edf2ee';ctx.fillRect(0,0,400,500);
            ctx.fillStyle='#3f5c4b';ctx.textAlign='center';ctx.font='80px sans-serif';ctx.fillText('GV',200,250);
            ctx.font='18px sans-serif';ctx.fillText('Portrait fixture',200,300);return canvas.toDataURL('image/png').split(',')[1];
        })()`), 'base64');
        const aboutPortraitFile = path.join(screenshots, 'about-portrait-fixture.png'); await fs.writeFile(aboutPortraitFile, aboutPortrait);
        const fillAboutArea = (label, value) => evaluate(`(() => {
            const field=document.querySelector('textarea[aria-label='+JSON.stringify(${JSON.stringify(label)})+']');
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,${JSON.stringify(value)});field.dispatchEvent(new Event('input',{bubbles:true}));
        })()`);
        const setAboutImage = async file => {
            const { root: doc } = await send('DOM.getDocument'); const { nodeId } = await send('DOM.querySelector', { nodeId: doc.nodeId, selector: 'input[name=aboutImage]' });
            await send('DOM.setFileInputFiles', { nodeId, files: [file] }); await wait('document.querySelector("[role=dialog] img[src^=blob]")?.naturalWidth > 0');
        };
        await view('/login'); await fill('input[name=email]', 'admin@example.com'); await fill('input[name=password]', 'secret123'); await click('Đăng nhập');
        await wait('location.pathname === "/admin/users"'); await view('/admin/about'); await aboutReady(); await wait("!!document.querySelector(\"input[aria-label=\\\"Tiêu đề giới thiệu trung tâm\\\"]\")");
        await fill('input[aria-label="Tiêu đề giới thiệu trung tâm"]', 'Âm nhạc & những người đồng hành');
        await fillAboutArea('Giới thiệu về trung tâm', 'DAT music center cùng bạn học đàn từng bước.\nKhông gian học tập và thực hành.');
        await fillAboutArea('Giới thiệu chung về đội ngũ', 'Những người cùng bạn đi từ hợp âm đến bài hát.');
        await click('Lưu nội dung giới thiệu'); await wait('document.body.textContent.includes("Đã lưu phần giới thiệu trung tâm và đội ngũ.")');
        assert.equal(state.about.settings.headline, 'Âm nhạc & những người đồng hành');
        await fillAboutArea('Giới thiệu chung về đội ngũ', 'Bản nháp được giữ khi quản lý thư viện ảnh.');
        for (const [caption, order] of [['Phòng học thử nghiệm', '10'], ['Không gian luyện tập thử nghiệm', '0']]) {
            await click('Thêm ảnh trung tâm'); await wait('!!document.querySelector("input[name=aboutImage]")');
            await fill('input[aria-label="Chú thích ảnh"]', caption); await fill('input[aria-label="Thứ tự hiển thị About us"]', order);
            await click('Lưu ảnh trung tâm'); assert.equal(await evaluate('document.querySelector("input[name=aboutImage]").validity.valueMissing'), true);
            await setAboutImage(path.join(root, 'frontend/public/media/guitar-study.jpg')); await click('Lưu ảnh trung tâm');
            await wait('!document.querySelector("[role=dialog]")'); await aboutReady(); await wait('!document.querySelector("button:disabled")?.textContent.includes("Tải lại")');
        }
        assert.equal(await evaluate("document.querySelector(\"textarea[aria-label=\\\"Giới thiệu chung về đội ngũ\\\"]\").value"), 'Bản nháp được giữ khi quản lý thư viện ảnh.');
        await click('Lưu nội dung giới thiệu'); await wait('document.body.textContent.includes("Đã lưu phần giới thiệu trung tâm và đội ngũ.")');
        for (const [name, visible] of [['Giảng viên An', true], ['Giảng viên Bình', false]]) {
            await click('Thêm giảng viên giới thiệu'); await wait('!!document.querySelector("input[name=aboutImage]")');
            await wait("!!document.querySelector(\"select[aria-label=\\\"Giảng viên giới thiệu\\\"]\") && !document.querySelector(\"select[aria-label=\\\"Giảng viên giới thiệu\\\"]\").disabled"); await select("select[aria-label=\"Giảng viên giới thiệu\"]", teacherAccounts.find(item => item.name === name)._id); await fill('input[aria-label="Chuyên môn giảng viên"]', 'Guitar Acoustic · Fingerstyle');
            await fillAboutArea('Giới thiệu giảng viên', 'Đồng hành cùng học viên luyện tập hợp âm và nhịp điệu theo từng bước.');
            await setAboutImage(aboutPortraitFile);
            if (!visible) await evaluate('document.querySelector("[role=dialog] input[type=checkbox]").click()');
            await click('Lưu giảng viên giới thiệu'); await wait('!document.querySelector("[role=dialog]")'); await aboutReady();
        }
        assert.equal(state.about.instructors.length, 2);
        await screenshot('admin-about-desktop');
        await view('/about'); await wait('document.querySelectorAll("[data-about-instructor]").length === 1');
        assert.equal(await evaluate('document.querySelector("main").textContent.includes("Giảng viên Bình")'), false);
        assert.equal(await evaluate('document.querySelector("main figure img").alt'), 'Không gian luyện tập thử nghiệm');
        await wait('[...document.querySelectorAll("main img")].every(img=>img.complete&&img.naturalWidth>0)'); await screenshot('about-desktop');
        await view('/admin/about'); await aboutReady(); await wait("!!document.querySelector(\"button[aria-label=\\\"Sửa Giảng viên An\\\"]\")");
        const originalPortrait = state.about.instructors[0].image;
        await clickLabel('Sửa Giảng viên An'); await fillAboutArea('Giới thiệu giảng viên', 'Giới thiệu mới về cách hướng dẫn và đồng hành cùng học viên.');
        await click('Lưu giảng viên giới thiệu'); await wait('!document.querySelector("[role=dialog]")'); await aboutReady(); assert.equal(state.about.instructors[0].image, originalPortrait);
        await clickLabel('Sửa Giảng viên An'); await setAboutImage(aboutPortraitFile); await click('Lưu giảng viên giới thiệu'); await wait('!document.querySelector("[role=dialog]")'); await aboutReady();
        assert.notEqual(state.about.instructors[0].image, originalPortrait); assert.equal(state.aboutFiles.has(originalPortrait), false);
        await clickLabel('Ẩn Giảng viên An'); await wait("!document.querySelector(\"button[aria-label=\\\"Ẩn Giảng viên An\\\"]\")");
        await view('/about'); await wait('document.querySelector("main").textContent.includes("Thông tin giảng viên đang được cập nhật.")');
        await view('/admin/about'); await aboutReady(); await wait("!!document.querySelector(\"button[aria-label=\\\"Hiện Giảng viên An\\\"]\")"); await clickLabel('Hiện Giảng viên An');
        await wait("!!document.querySelector(\"button[aria-label=\\\"Ẩn Giảng viên An\\\"]\")");
        await clickLabel('Ẩn Phòng học thử nghiệm'); await wait("!!document.querySelector(\"button[aria-label=\\\"Hiện Phòng học thử nghiệm\\\"]\")");
        await view('/about'); await wait('document.querySelectorAll("main figure").length === 1');
        await view('/admin/about'); await aboutReady(); await wait("!!document.querySelector(\"button[aria-label=\\\"Hiện Phòng học thử nghiệm\\\"]\")"); await clickLabel('Hiện Phòng học thử nghiệm');
        await wait("!!document.querySelector(\"button[aria-label=\\\"Ẩn Phòng học thử nghiệm\\\"]\")");
        await evaluate('window.confirm=()=>true'); await clickLabel('Xóa Giảng viên Bình');
        await wait("!document.querySelector(\"button[aria-label=\\\"Sửa Giảng viên Bình\\\"]\")"); assert.equal(state.about.instructors.length, 1);
        for (const width of [390, 320]) {
            await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
            await view('/about'); await wait('document.querySelectorAll("[data-about-instructor]").length === 1'); assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'), true); await screenshot(`about-${width}`);
            await view('/admin/about'); await aboutReady(); await wait("!!document.querySelector(\"button[aria-label=\\\"Sửa Giảng viên An\\\"]\")"); await clickLabel('Sửa Giảng viên An');
            assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'), true); await screenshot(`admin-about-editor-${width}`); await closeTopModal();
        }
        pass('About us settings, photo gallery and individual instructor portraits/bios support admin edits, order, hide/show, deletion, draft preservation, image replacement and mobile layouts');

        await require('./scenarios/logout.cjs')({ send, evaluate, view, wait, click, clickLabel, closeTopModal, screenshot, pass });

        // Both instructor selectors are backed by the account directory.
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await evaluate('localStorage.setItem("token", "test-admin"); localStorage.setItem("user", JSON.stringify({id:"admin",name:"Admin",role:"admin"}))');
        await view('/admin/courses'); await wait('!!document.querySelector("main table tbody button[aria-label]")');
        state.failTeachers = true; await clickLabel(`Sửa khóa học ${courses[0].title}`);
        await wait('document.querySelector("[role=dialog]")?.textContent.includes("Không thể tải danh sách giảng viên thử nghiệm")');
        assert.equal(await evaluate('[...document.querySelectorAll("[role=dialog] button")].find(button => button.textContent.trim() === "Lưu").disabled'), true);
        state.failTeachers = false; await click('Tải lại giảng viên');
        await wait(`document.querySelector('select[name=teacherId] option[value="${teacherAccounts[0]._id}"]') !== null`);
        assert.equal(await evaluate('!!document.querySelector("input[name=teacherName]")'), false);
        await select('select[name=teacherId]', teacherAccounts[0]._id); await click('Lưu'); await wait('!document.querySelector("[role=dialog]")');
        assert.equal(courses[0].teacherId, teacherAccounts[0]._id); assert.equal(courses[0].teacherName, teacherAccounts[0].name);
        await clickLabel(`Sửa khóa học ${courses[0].title}`); await wait('!!document.querySelector("select[name=teacherId]:not(:disabled)")');
        assert.equal(await evaluate('document.querySelector("select[name=teacherId]").value'), teacherAccounts[0]._id);
        await screenshot('course-teacher-selector-desktop');
        await select('select[name=teacherId]', teacherAccounts[1]._id); await click('Lưu'); await wait('!document.querySelector("[role=dialog]")');
        assert.equal(courses[0].teacherName, teacherAccounts[1].name);
        state.emptyTeachers = true; await click('Thêm khóa học');
        await wait('document.querySelector("[role=dialog]")?.textContent.includes("Chưa có tài khoản giảng viên")'); await closeTopModal();
        await view('/admin/about'); await aboutReady(); await click('Thêm giảng viên giới thiệu');
        await wait('document.querySelector("[role=dialog]")?.textContent.includes("Chưa có tài khoản giảng viên")');
        assert.equal(await evaluate('[...document.querySelectorAll("[role=dialog] button")].find(button => button.textContent.includes("Lưu giảng viên")).disabled'), true);
        await closeTopModal(); state.emptyTeachers = false;
        const selectedProfile = state.about.instructors[0], preservedPortrait = selectedProfile.image, preservedBio = selectedProfile.biography;
        await clickLabel(`Sửa ${selectedProfile.name}`);
        await wait(`!!document.querySelector(${JSON.stringify('select[aria-label="Giảng viên giới thiệu"]:not(:disabled)')})`);
        assert.equal(await evaluate(`document.querySelector(${JSON.stringify('select[aria-label="Giảng viên giới thiệu"]')}).value`), teacherAccounts[0]._id);
        assert.equal(await evaluate(`!!document.querySelector(${JSON.stringify('input[aria-label="Tên giảng viên giới thiệu"]')})`), false);
        await screenshot('about-teacher-selector-desktop');
        await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), true); await screenshot('about-teacher-selector-mobile');
        await select('select[aria-label="Giảng viên giới thiệu"]', teacherAccounts[1]._id); await click('Lưu giảng viên giới thiệu'); await wait('!document.querySelector("[role=dialog]")'); await aboutReady();
        assert.equal(state.about.instructors[0].teacherId, teacherAccounts[1]._id); assert.equal(state.about.instructors[0].name, teacherAccounts[1].name);
        assert.equal(state.about.instructors[0].image, preservedPortrait); assert.equal(state.about.instructors[0].biography, preservedBio);
        await evaluate('localStorage.removeItem("token"); localStorage.removeItem("user")');
        await view('/about'); await wait(`document.querySelector('[data-about-instructor]')?.textContent.includes(${JSON.stringify(teacherAccounts[1].name)})`);
        await view(`/courses/${courses[0].slug}`); await wait('document.body.textContent.includes("Về khóa học")');
        pass('course and About us teacher fields select real account IDs, preserve selection and portrait/bio on reassignment, handle empty/error/retry states and fit mobile');

        // Public trial video lifecycle is independent of the paid curriculum.
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await evaluate('localStorage.setItem("token", "test-admin"); localStorage.setItem("user", JSON.stringify({id:"admin",name:"Admin",role:"admin"}))');
        await view(`/admin/lectures?course=${courses[0]._id}`);
        await wait('document.querySelector("[data-course-trial]")?.textContent.includes("Thêm video học thử")');
        const paidLessonsBeforeTrial = state.lectureOutlines.get(courses[0]._id).totalLessons;
        await click('Thêm video học thử'); await fill('input[name=title]', 'Khởi đầu cùng guitar'); await setLectureFile(); await click('Lưu video học thử');
        await wait('!document.querySelector("[role=dialog]") && document.querySelector("[data-course-trial]")?.textContent.includes("Khởi đầu cùng guitar")');
        await click('Xem video học thử'); await wait('document.querySelector("[role=dialog] video")?.readyState >= 2');
        await evaluate('document.querySelector("[role=dialog] video").play()', true); await wait('document.querySelector("[role=dialog] video")?.currentTime > 0');
        await closeTopModal(); await screenshot('admin-course-trial-desktop');
        await select('select[aria-label="Chọn khóa học tự học"]', courses[1]._id);
        await wait('document.querySelector("[data-course-trial]")?.textContent.includes("Chưa có video học thử")');
        await select('select[aria-label="Chọn khóa học tự học"]', courses[0]._id);
        await wait('document.querySelector("[data-course-trial]")?.textContent.includes("Khởi đầu cùng guitar")');
        await click('Thay video học thử'); await fill('input[name=title]', 'Trải nghiệm guitar'); await setLectureFile();
        state.failTrialUpload = true; await click('Lưu video học thử');
        await wait('document.querySelector("[role=dialog] [role=alert]")?.textContent.includes("Hãy thử lại")');
        assert.equal(trials.get(courses[0]._id).title, 'Khởi đầu cùng guitar');
        state.failTrialUpload = false; await click('Lưu video học thử');
        await wait('!document.querySelector("[role=dialog]") && document.querySelector("[data-course-trial]")?.textContent.includes("Trải nghiệm guitar")');
        await clickLabel('Gỡ video học thử'); await click('Hủy'); assert.ok(trials.has(courses[0]._id));
        await clickLabel('Gỡ video học thử'); await click('Gỡ video'); await wait('!document.querySelector("[role=dialog]") && document.querySelector("[data-course-trial]")?.textContent.includes("Chưa có video học thử")');
        assert.equal(trials.has(courses[0]._id), false);
        await click('Thêm video học thử'); await fill('input[name=title]', 'Trải nghiệm guitar'); await setLectureFile(); await click('Lưu video học thử'); await wait('!document.querySelector("[role=dialog]")');
        assert.equal(state.lectureOutlines.get(courses[0]._id).totalLessons, paidLessonsBeforeTrial);
        await evaluate('localStorage.removeItem("token"); localStorage.removeItem("user")');
        await view(`/courses/${courses[0].slug}`); await wait('document.querySelector("main video")?.readyState >= 2');
        assert.equal(await evaluate('localStorage.getItem("token")'), null);
        assert.match(await evaluate('document.querySelector("main video").getAttribute("src")'), /\/trial\/video/);
        await evaluate('document.querySelector("main video").play()', true); await wait('document.querySelector("main video")?.currentTime > 0');
        await evaluate('document.getElementById("course-trial-heading").scrollIntoView({block:"center"})'); await screenshot('public-course-trial-desktop');
        await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
        await evaluate('document.querySelector("main video").scrollIntoView({block:"center"})');
        assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), true); await screenshot('public-course-trial-mobile');
        await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
        await view(`/courses/${courses[1].slug}`); await wait('document.body.textContent.includes("Về khóa học") && !document.body.textContent.includes("Đang tải video học thử")');
        assert.equal(await evaluate('!!document.querySelector("#course-trial-heading")'), false);
        pass('admin uploads/previews/replaces/removes a course trial, recovers from failed upload, keeps paid lessons unchanged; anonymous visitors play it on desktop/mobile, other courses remain separate');

        // A timed-out invoice stays cancelled; it cannot renew or unlock files.
        const expiredOrder = { _id: '0123456789abcdef01234606', kind: 'digital', productTitle: 'Expiry fixture', customerEmail: 'expiry@example.com', reference: 'GT-EXPIRY-FIXTURE', amount: 30000,
            bank: 'Fixture', accountNumber: '123456', status: 'cancelled', paymentState: 'cancelled', expiresAt: new Date(Date.now() - 60000).toISOString(), qrUrl: null };
        tabOrders.push(expiredOrder);
        await evaluate(`localStorage.removeItem('token');localStorage.removeItem('user');sessionStorage.setItem('tab-purchase-owner','guest');sessionStorage.setItem('tab-purchases',JSON.stringify([{id:${JSON.stringify(expiredOrder._id)},token:'${'f'.repeat(64)}'}]))`);
        await view(`/tabs/orders/${expiredOrder._id}`); await wait('document.body.textContent.includes("Đơn đã hủy do quá 30 phút")');
        assert.equal(await evaluate('!!document.querySelector("main img[alt*=QR]")'), false);
        assert.equal(await evaluate('Array.from(document.querySelectorAll("button")).some(button => button.textContent.includes("Gia hạn QR"))'), false);
        assert.equal(expiredOrder.amount, 30000); assert.equal(expiredOrder.reference, 'GT-EXPIRY-FIXTURE');
        assert.equal(expiredOrder.status, 'cancelled');
        await evaluate(`localStorage.setItem('token','test-student');localStorage.setItem('user',JSON.stringify(${JSON.stringify(user)}))`);
        await view('/profile'); await wait('!!document.querySelector("input[name=currentPassword]")');
        await fill('input[name=currentPassword]', 'old123'); await fill('input[name=newPassword]', 'new123'); await click('Đổi mật khẩu');
        await wait('location.pathname === "/login" && localStorage.getItem("token") === null');
        pass('a cancelled QR has no renewal or paid files, retains its reference/amount, and changing password signs out the old session');

        await teacherClassesScenario();
        await tabCartScenario();
        await cartSelectionScenario();
        await courseInstructorScenario();
        await motionScenario();

        // Every page, at all six requested viewport widths. Tables scroll inside
        // their regions; the page itself must never overflow horizontally.
        state.studentGroup = 'both'; state.hasEnrollment = true; state.paid = true;
        const groups = [
            { role: null, routes: ['/', '/about', '/courses', '/courses/guitar-co-ban', '/tabs', '/contact', '/contact/request', '/activate', '/cart', '/login', '/register', '/forgot-password', '/verify-email', '/reset-password', '/tabs/orders/0123456789abcdef01234602'] },
            { role: 'admin', routes: ['/dashboard', '/admin/about', '/admin/users', '/admin/courses', '/admin/courses?view=categories', '/admin/lectures', '/admin/lectures?course=' + courses[0]._id, '/admin/coupons', '/admin/tabs', '/admin/classes', '/admin/enrollments', '/admin/tuition', '/admin/materials', '/consultations', '/consultations?view=classes', '/admin/contacts', '/profile'] },
            { role: 'student', routes: ['/dashboard', '/student/classes', '/student/assignments', '/student/materials', '/student/lectures', '/student/lectures?course=' + courses[0]._id, '/student/orders', '/student/tuition', '/consultations', '/profile'] },
            { role: 'teacher', routes: ['/dashboard', '/teacher/classes', '/teacher/assignments', '/teacher/materials', '/consultations', '/profile'] },
        ];
        const responsiveResults = [];
        for (const width of [1440, 1280, 1024, 768, 390, 320]) {
            await send('Emulation.setDeviceMetricsOverride', { width, height: width < 768 ? 844 : 1000, deviceScaleFactor: 1, mobile: width < 768 });
            for (const group of groups) {
                await evaluate(group.role ? `localStorage.setItem('token', 'test-${group.role}'); localStorage.setItem('user', JSON.stringify({ ...${JSON.stringify(user)}, role: '${group.role}' }));` : 'localStorage.removeItem("token"); localStorage.removeItem("user");');
                for (const route of group.routes) {
                    await view(route); await wait('!!document.querySelector("h1")');
                    await wait('!document.querySelector("main")?.textContent.includes("Đang tải") && !document.querySelector("main")?.textContent.includes("Đang mở cuộc trò chuyện") && !document.querySelector("main .skeleton")', `Loaded content: ${group.role || 'public'} ${route}`);
                    await pause(100);
                    await evaluate('document.fonts.ready');
                    const dimensions = await evaluate('({ width: innerWidth, scroll: document.documentElement.scrollWidth, heading: document.querySelector("h1").textContent, path: location.pathname })');
                    if (dimensions.scroll > width) {
                        await screenshot(`overflow-${width}-${route.replace(/[^a-z0-9]/gi, '-')}`);
                        const overflow = await evaluate(`([...document.querySelectorAll('main *')].filter(node => { const r = node.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !node.closest('[role="region"], .overflow-x-auto'); }).slice(0, 8)).map(node => ({tag:node.tagName, classes:node.className, text:node.textContent.slice(0,100)}))`);
                        assert.fail(`${group.role || 'public'} ${route} at ${width}px overflows by ${dimensions.scroll - width}px: ${JSON.stringify(overflow)}`);
                    }
                    assert.equal(dimensions.path, route.split('?')[0], `Unexpected redirect: ${route}`);
                    responsiveResults.push({ role: group.role || 'public', route, viewport: width, ...dimensions });
                    if ([1440, 390, 320].includes(width) && ['/', '/login', '/courses', '/admin/users', '/dashboard', '/student/classes', '/teacher/classes', '/tabs', '/profile'].includes(route)) {
                        await screenshot(`redesign-${group.role || 'public'}-${route === '/' ? 'home' : route.slice(1).replaceAll('/', '-')}-${width}`);
                    }
                }
            }
            pass(`all ${groups.reduce((total, group) => total + group.routes.length, 0)} page views fit ${width}px without page overflow`);
        }
        await fs.writeFile(path.join(screenshots, 'responsive-results.json'), JSON.stringify(responsiveResults, null, 2));
        assert.deepEqual(exceptions, []); pass('no uncaught browser exceptions');
        await send('Browser.close'); closed = true;
    } finally {
        socket?.close(); if (browser && !closed) browser.kill();
        server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
        await pause(300);
        const resolved = path.resolve(profile), tempRoot = path.resolve(os.tmpdir());
        if (resolved.startsWith(tempRoot + path.sep) && path.basename(resolved).startsWith('guitar-ui-smoke-')) {
            await fs.rm(resolved, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(() => {});
        }
    }
}
main().catch(error => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
