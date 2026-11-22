import { LayoutDashboard, GraduationCap, PlayCircle, FolderOpen, ClipboardList, MessagesSquare, UserCircle } from 'lucide-react';

export function studentNavigation({ hasEnrollment, hasSelfPaced, hasLiveLearning, canPayTuition = hasLiveLearning }, account = false) {
  const items = [];
  if (hasEnrollment) {
    items.push({ to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', desc: 'Tổng quan học tập' });
    if (hasLiveLearning) items.push({ to: '/student/classes', icon: GraduationCap, label: 'Lớp học của tôi', desc: 'Xem lịch học, giảng viên và phòng học' });
    if (hasSelfPaced) items.push({ to: '/student/lectures', icon: PlayCircle, label: 'Bài giảng', desc: 'Mở chương và xem video khóa tự học' });
    items.push({ to: '/student/materials', icon: FolderOpen, label: 'Thư viện tài liệu', desc: 'Xem trực tiếp hoặc tải tài liệu học' });
  }
  items.push({ to: '/student/orders', icon: ClipboardList, label: hasEnrollment ? 'Lịch sử đơn hàng' : 'Lịch sử mua hàng', desc: 'Theo dõi đơn hàng và thanh toán' });
  if (hasLiveLearning) items.push(
    { to: '/student/assignments', icon: ClipboardList, label: 'Bài tập', desc: 'Xem và nộp bài tập của lớp' },
  );
  if (canPayTuition) items.push({ to: '/student/tuition', icon: ClipboardList, label: 'Học phí hàng tháng', desc: 'Xem hạn nộp và thanh toán học phí QR' });
  items.push({ to: '/consultations', icon: MessagesSquare, label: 'Nhắn tin với admin', desc: 'Trao đổi với trung tâm' });
  if (account || hasSelfPaced || !hasLiveLearning) items.push({ to: '/profile', icon: UserCircle, label: account ? 'Hồ sơ tài khoản' : 'Hồ sơ', desc: 'Cập nhật thông tin tài khoản' });
  return items;
}
