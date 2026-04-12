require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./src/models/User');
const Course = require('./src/models/Course');
const Product = require('./src/models/Product');

mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/guitar_center').then(async () => {
    console.log('🔗 Connected to MongoDB for seeding...');

    // 1. Seed Users (If not exists)
    const adminCheck = await User.findOne({ email: 'admin@example.com' });
    let adminId, teacherId;
    if (!adminCheck) {
        console.log('Seeding initial users...');
        const users = [
            { name: 'Admin Tín', email: 'admin@example.com', password: 'password123', role: 'admin' },
            { name: 'Giảng viên Phúc', email: 'teacher@example.com', password: 'password123', role: 'teacher' },
            { name: 'Học viên Tài', email: 'student@example.com', password: 'password123', role: 'student' }
        ];
        for (let u of users) {
            await User.create(u);
        }
    }
    
    adminId = (await User.findOne({ email: 'admin@example.com' }))._id;
    teacherId = (await User.findOne({ email: 'teacher@example.com' }))._id;

    // 2. Clear current catalog data
    await Course.deleteMany({});
    await Product.deleteMany({});
    console.log('🗑️ Cleared old Courses and Products');

    // 3. Seed Courses
    const courses = [
        {
            title: 'Guitar Acoustic Cơ Bản',
            description: 'Khóa học hoàn hảo cho người mới bắt đầu. Nắm vững nhịp điệu, hợp âm cơ bản và tự đệm hát được sau 2 tháng.',
            price: 2500000,
            duration: '2 tháng',
            teacherName: 'Giảng viên Phúc'
        },
        {
            title: 'Guitar Fingerstyle Nâng Cao',
            description: 'Nâng tầm kỹ năng với khóa Fingerstyle. Học cách kết hợp giai điệu, hợp âm và nhịp điệu (percussive) cùng lúc trên 1 cây đàn.',
            price: 4500000,
            duration: '3 tháng',
            teacherName: 'Giảng viên Phúc'
        },
        {
            title: 'Guitar Classic Chuẩn Sinh Viên',
            description: 'Dành cho đối tượng yêu âm nhạc cổ điển nhẹ nhàng. Luyện ngón kỹ thuật tremolo và nốt nhạc hàn lâm.',
            price: 3200000,
            duration: '2.5 tháng',
            teacherName: 'Giảng viên Phúc'
        }
    ];

    await Course.insertMany(courses);
    console.log('✅ Seeded Courses');

    // 4. Seed Products (Shop)
    const products = [
        {
            name: 'Đàn Guitar Acoustic Yamaha F310',
            category: 'guitar_acoustic',
            brand: 'Yamaha',
            price: 3290000,
            stock: 15,
            description: 'Cây đàn huyền thoại quốc dân cho sinh viên và người mới. Âm vang sáng, action chuẩn không đau tay. Gỗ ép chất lượng cao từ Indonesia.',
            specifications: {
               'Loại gỗ': 'Gỗ vân sam (Spruce)',
               'Kích cỡ': '41 inch',
               'Màu sắc': 'Gỗ tự nhiên'
            },
            images: [
               'https://images.unsplash.com/photo-1550291652-6ea9114a47b1?auto=format&fit=crop&q=80'
            ],
            status: 'active',
            createdBy: adminId
        },
        {
            name: 'Đàn Guitar Classic Cordoba C5',
            category: 'guitar_classic',
            brand: 'Cordoba',
            price: 8500000,
            stock: 5,
            description: 'Đàn guitar Classic Cordoba C5 mang đến âm thanh ấm áp, mộc mạc đặc trưng của nghệ thuật Tây Ban Nha.',
            specifications: {
               'Loại gỗ': 'Tuyệt tùng (Cedar top)',
               'Dây': 'Nylon Savarez'
            },
            images: [
               'https://images.unsplash.com/photo-1629853965565-38ceebd6b9ff?auto=format&fit=crop&q=80'
            ],
            status: 'active',
            createdBy: adminId
        },
        {
            name: 'Capo Alice A007D Cao Cấp',
            category: 'capo',
            brand: 'Alice',
            price: 150000,
            stock: 50,
            description: 'Capo kẹp hợp kim nhôm siêu nhẹ, siêu chắc. Giúp nâng tone bài hát dễ dàng trên mọi cây đàn.',
            specifications: {},
            images: [
               'https://images.unsplash.com/photo-1549444738-6b21bcafbdce?auto=format&fit=crop&q=80' 
            ],
            status: 'active',
            createdBy: adminId
        },
        {
            name: 'Dây Đàn Elixir Phosphor Bronze (Cỡ 11)',
            category: 'day_dan',
            brand: 'Elixir',
            price: 450000,
            stock: 0, // Hết hàng
            description: 'Bộ dây cao cấp với màng phủ Nanoweb chống rỉ sét đỉnh cao, giữ tone sáng tới 6 tháng. Bạn đồng hành của những tay biểu diễn.',
            specifications: {
               'Cỡ dây': '0.11 - 0.52',
               'Vật liệu': 'Đồng đỏ (Phosphor Bronze)'
            },
            images: [
               'https://images.unsplash.com/photo-1510915361894-db8b60106cb1?auto=format&fit=crop&q=80'
            ],
            status: 'active',
            createdBy: adminId
        }
    ];

    await Product.insertMany(products);
    console.log('✅ Seeded Products');

    console.log('🎉 TOÀN BỘ DATA MẪU ĐÃ ĐƯỢC ĐỔ THÀNH CÔNG!');
    process.exit(0);
}).catch(console.error);
