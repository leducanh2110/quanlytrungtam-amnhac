import { LayoutDashboard, PlayCircle, FolderOpen, ClipboardList, MessagesSquare, UserCircle } from 'lucide-react';

export function studentNavigation({ hasEnrollment, hasSelfPaced }, account = false) {
  const items = [];
  if (hasEnrollment) {
    items.push({ to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', desc: 'Tổng quan học tập' });
    if (hasSelfPaced) items.push({ to: '/student/lectures', icon: PlayCircle, label: 'Bài giảng', desc: 'Mở chương và xem video khóa tự học' });
    items.push({ to: '/student/materials', icon: FolderOpen, label: 'Thư viện tài liệu', desc: 'Xem trực tiếp hoặc tải tài liệu học' });
  }
  items.push({ to: '/student/orders', icon: ClipboardList, label: hasEnrollment ? 'Lịch sử đơn hàng' : 'Lịch sử mua hàng', desc: 'Theo dõi đơn hàng và thanh toán' });
  items.push({ to: '/consultations', icon: MessagesSquare, label: 'Nhắn tin với admin', desc: 'Trao đổi với trung tâm' });
  items.push({ to: '/profile', icon: UserCircle, label: account ? 'Hồ sơ tài khoản' : 'Hồ sơ', desc: 'Cập nhật thông tin tài khoản' });
  return items;
}
