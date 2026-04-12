# 🎸 Hệ Thống Quản Lý Trung Tâm Điện Tử (Guitar Center)

Một giải pháp toàn diện cho việc quản lý nền tảng đào tạo âm nhạc kết hợp cửa hàng thương mại điện tử. 
Đồ án được xây dựng bằng thiết kế **Minimalist UI** hiện đại, kết hợp ReactJS (Frontend) & NodeJS (Backend).

## 🚀 Tính năng nổi bật

### 1. Hệ thống Phân Quyền (RBAC)
- Khách hàng vãng lai: Xem cửa hàng, xem khóa học.
- Học viên (Student): Mua sắm nhạc cụ, gửi bài tập, tham khảo kho tài liệu.
- Giảng viên (Teacher): Giao bài tập, quản lý kho giáo trình PDF âm nhạc.
- Quản trị viên (Admin): Bảng điều khiển tài chính (doanh thu), quản lý User, Khoảng học, Lớp học.

### 2. E-Commerce (Shop) - Module Bán Hàng
- Giỏ hàng thời gian thực lưu trên trình duyệt (LocalStorage).
- Thanh toán / Checkout (Trừ tồn kho).
- Admin quản lý hóa đơn khách hàng đặt. Quản lý số lượng tồn của kho nhanh chóng bằng Modal.

### 3. Thống Kê Tài Chính Cao Cấp (Finance)
- Tích hợp biểu đồ trực quan Recharts (Biểu đồ Vùng thu/chi, Biểu đồ Cột thống kê dòng tiền kinh doanh - học phí).

---

## 🛠 Công nghệ sử dụng

- **Frontend:** React 19, Vite, TailwindCSS v4, React Router v7, React Hook Form, Recharts.
- **Backend:** NodeJS, Express.js (REST API), Multer (Quản lý file/ảnh upload).
- **Database:** MongoDB (Sử dụng thư viện Mongoose).
- **Bảo mật:** JWT (JSON Web Token), Bcrypt (Mã hóa mật khẩu), chống XSS, Rate Limit (Tránh Brute-force).

---

## 📦 Cài đặt và Khởi chạy Phát triển (Development)

Yêu cầu môi trường: Có **NodeJS** (Phiên bản v20 trở lên) và **MongoDB** (Local hoặc Atlas URL).

### 1. Thiết lập Backend
```bash
# Di chuyển vào thư mục gốc hoặc terminal hiện tại
cd quan-ly-trung-tam-guitar

# Cài đặt thư viện Nodejs
npm install

# (Tùy chọn) Chạy lệnh đổ dữ liệu giả lập (sản phẩm, khóa học, 3 tài khoản Admin/Giảng viên/Học viên)
node seed.js

# Khởi chạy server Backend (chạy ở cổng 5000)
# Dùng node mặc định hoặc nodemon nếu đang làm code
node src/app.js
```

### 2. Thiết lập Frontend
Mở **1 cửa sổ Terminal thứ hai** và thực hiện:
```bash
# Đi vào thư mục giao diện React
cd frontend

# Cài đặt thư viện cho React
npm install

# Khởi chạy giao diện (chạy ở cổng 5173 và proxy qua 5000)
npm run dev
```

Bây giờ bạn có thể trải nghiệm trang web qua **http://localhost:5173**. Các tài khoản (Nếu bạn đã chạy lệnh `node seed.js`):
- Quản trị: `admin@example.com` / `password123`
- Giáo viên: `teacher@example.com` / `password123`
- Học viên: `student@example.com` / `password123`

---

## 🚀 Chạy Chế Độ Thực Chiến (Production / Deployment)

Khi bạn muốn đưa web lên Hosting/VPS, bạn không cần phải chạy 2 terminal (Port 5000 & 5173) như trên nữa. Bạn có thể gộp Frontend vào chung với backend NodeJs:

```bash
# 1. Đi vào front end và Build ra các file nén tĩnh (React)
cd frontend
npm run build

# 2. Quay lại thư mục gốc NodeJS
cd ..

# 3. Yêu cầu Nodejs chạy chế độ Production (Nó sẽ tự nhận diện thư mục frontend/dist lúc nãy)
# Trên Windows PowerShell:
$env:NODE_ENV="production"; node src/app.js

# Trên Mac/Linux (bash):
NODE_ENV=production node src/app.js
```
Lúc này toàn bộ dự án API và Giao Diện đều chạy chung tại địa chỉ: **http://localhost:5000**. Bạn dùng duy nhất cổng này để Deploy cho người dùng cuối.