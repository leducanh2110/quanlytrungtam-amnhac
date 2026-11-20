require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./src/models/User');

mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/guitar_center').then(async () => {
    console.log('🔗 Connected to MongoDB for seeding...');

    // 1. Seed Admin User
    const adminCheck = await User.findOne({ email: 'admin@example.com' });
    if (!adminCheck) {
        console.log('Seeding initial admin...');
        await User.create({ name: 'Đức Anh', email: 'admin@example.com', password: 'password123', role: 'admin' });
    } else {
        // Cập nhật lại tên Admin nếu admin đã tồn tại
        if (adminCheck.name !== 'Đức Anh') {
            adminCheck.name = 'Đức Anh';
            await adminCheck.save();
        }
    }
    
    console.log('🎉 TOÀN BỘ DATA MẪU ĐÃ ĐƯỢC ĐỔ THÀNH CÔNG (Chỉ có tài khoản Admin)');
    process.exit(0);
}).catch(console.error);
