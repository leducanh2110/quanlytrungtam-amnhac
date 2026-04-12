const dotenv = require('dotenv');
dotenv.config();

const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const hpp = require('hpp');
const morgan = require('morgan');

const connectDB = require('./config/db');
const xssSanitizer = require('./middlewares/xssSanitizer');
const { globalLimiter } = require('./middlewares/rateLimiter');
const { notFound, errorHandler } = require('./middlewares/errorHandler');

// Routes
const authRoutes = require('./routes/authRoutes');
const courseRoutes = require('./routes/courseRoutes');
const enrollmentRoutes = require('./routes/enrollmentRoutes');
const userRoutes = require('./routes/userRoutes');
const classRoutes = require('./routes/classRoutes');
const learningPathRoutes = require('./routes/learningPathRoutes');
const assignmentRoutes = require('./routes/assignmentRoutes');
const submissionRoutes = require('./routes/submissionRoutes');
const materialRoutes = require('./routes/materialRoutes');
const productRoutes = require('./routes/productRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const financeRoutes = require('./routes/financeRoutes');
const orderRoutes = require('./routes/orderRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes'); // User added

connectDB();

const app = express();

// ================================================================
// BẢO MẬT — Middleware (thứ tự quan trọng!)
// ================================================================

// 1. Helmet — bảo mật HTTP headers (ẩn X-Powered-By, thêm CSP, HSTS...)
app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // cho phép load ảnh/file từ /uploads
}));

// 2. CORS — kiểm soát origin
app.use(cors({
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
}));

// 3. Rate Limiter — chống brute force / DDoS (2000 req / 15 phút / IP)
app.use('/api', globalLimiter);

// 4. Logging — ghi log mọi request
if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
}

// 5. Body parser — giới hạn kích thước request body (chống payload quá lớn)
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// 6. MongoDB Injection — chặn query injection ($gt, $ne...)
app.use(mongoSanitize({
    replaceWith: '_',
    onSanitize: ({ req, key }) => {
        console.warn(`[SECURITY] Blocked NoSQL injection attempt on ${key}`);
    },
}));

// 7. XSS — sanitize HTML entities trong input
app.use(xssSanitizer);

// 8. HPP — chống HTTP Parameter Pollution (duplicate query params)
app.use(hpp());

// ================================================================
// STATIC FILES
// ================================================================
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// ================================================================
// API ROUTES
// ================================================================
app.use('/api/auth', authRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/users', userRoutes);
app.use('/api/classes', classRoutes);
app.use('/api/learning-paths', learningPathRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/materials', materialRoutes);
app.use('/api/products', productRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/attendance', attendanceRoutes);

// ================================================================
// DEPLOYMENT SETUP
// ================================================================
if (process.env.NODE_ENV === 'production') {
    // Serve frontend build files
    app.use(express.static(path.join(__dirname, '../frontend/dist')));
    
    // Catch-all route to serve React index.html for SPA routing
    app.get('*', (req, res) => {
        res.sendFile(path.join(__dirname, '../frontend/dist/index.html'));
    });
} else {
    app.get('/', (req, res) => {
        res.send('API Guitar Center is running in Development mode...');
    });
}
// ================================================================
// ERROR HANDLING — phải đặt SAU tất cả routes
// ================================================================
app.use(notFound);      // 404 handler
app.use(errorHandler);  // Centralized error handler

// ================================================================
// START SERVER
// ================================================================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`🚀 Server started on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
});