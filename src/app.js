const dotenv = require('dotenv');
dotenv.config();

console.log("JWT Secret là:", process.env.JWT_SECRET);

const express = require('express');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const courseRoutes = require('./routes/courseRoutes'); // Đảm bảo đã có dòng này
const enrollmentRoutes = require('./routes/enrollmentRoutes'); // Đảm bảo đã có dòng này

connectDB();

const app = express(); // PHẢI ĐẶT DÒNG NÀY TRƯỚC KHI DÙNG app.use

// Middleware
app.use(express.json());
app.use(express.static('public')); // Bây giờ dòng này mới chạy được

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/enrollments', enrollmentRoutes);

app.get('/', (req, res) => {
    res.send('API Guitar Center is running...');
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`🚀 Server started on port ${PORT}`);
});