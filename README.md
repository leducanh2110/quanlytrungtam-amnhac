# DAT Music Center — Hệ thống Quản lý Trung tâm Âm nhạc —

Ứng dụng web toàn phần (Full-stack) phục vụ quản lý trung tâm âm nhạc & guitar: quản lý khóa học, bài giảng, học liệu, tab nhạc, đăng ký học, thanh toán QR trực tuyến và trao đổi/hỗ trợ học viên.

## Công nghệ sử dụng—

- **Backend:** Node.js, Express, MongoDB (Mongoose), JWT Authentication
- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router, Axios, Recharts, Lucide Icons
- **Lưu trữ & Dịch vụ tích hợp:**
  - Lưu trữ tệp cục bộ hoặc Backblaze B2 (`@aws-sdk/client-s3`)
  - Thanh toán chuyển khoản QR qua SePay (Webhook & đối soát giao dịch)
  - Gửi email qua SMTP (Nodemailer) hoặc Brevo API
- **Triển khai:** Backend (Render) & Frontend (Vercel)

## Các module chính

- `auth` & `users`: Đăng ký, đăng nhập, phân quyền người dùng/giảng viên/quản trị viên
- `courses`, `lectures`, `materials`: Quản lý khóa học, bài giảng và học liệu
- `tabs`: Quản lý và bán/chia sẻ tab nhạc
- `enrollments` & `payments`: Đăng ký khóa học, giỏ hàng, thanh toán QR SePay và kích hoạt quyền học
- `chat` & `contacts`: Nhắn tin và liên hệ tư vấn/học thử
- `dashboard`, `about`, `seo`: Thống kê quản trị, trang giới thiệu và tối ưu SEO

## Cấu trúc thư mục

```text
quanlytrungtam-amnhac/
├── frontend/          # Mã nguồn React + Vite + Tailwind CSS
├── src/
│   ├── config/        # Cấu hình DB, env, proxy, indexes
│   ├── middlewares/   # Xử lý lỗi, rate limiter, validator
│   ├── modules/       # Các module nghiệp vụ (auth, courses, payments, ...)
│   └── shared/        # Tiện ích dùng chung (mail, storage, utils)
├── scripts/           # Script seed admin, kiểm tra dữ liệu, chạy test DB/UI
├── test/              # Bộ kiểm thử bằng node --test
└── .env.example       # Mẫu biến môi trường cho Backend
```

## Cài đặt và chạy local

### 1. Yêu cầu môi trường
- Node.js (khuyến nghị bản LTS)
- MongoDB (chạy local hoặc MongoDB Atlas)

### 2. Cài đặt dependencies

```bash
# Cài đặt cho Backend (tại thư mục gốc)
npm install

# Cài đặt cho Frontend
cd frontend
npm install
cd ..
```

### 3. Cấu hình biến môi trường

Sao chép file mẫu và điền các thông tin cần thiết:

```bash
cp .env.example .env
cp frontend/.env.example frontend/.env
```

> **Lưu ý:** Không commit file `.env` chứa thông tin nhạy cảm lên Git.

### 4. Khởi tạo tài khoản Admin (tùy chọn)

```bash
npm run seed:admin
```

### 5. Chạy ứng dụng

```bash
# Chạy đồng thời Backend và Frontend
npm run dev:all
```

Hoặc chạy riêng lẻ:

```bash
# Backend (mặc định http://localhost:5000)
npm run dev

# Frontend (mặc định http://localhost:5173)
npm run dev:frontend
```

## Kiểm thử (Testing)

```bash
# Chạy unit/integration tests
npm test

# Chạy tests với MongoDB
npm run test:db

# Build frontend và chạy UI tests
npm run test:ui
```
