import { useAuth } from '../contexts/AuthContext';
import { Card } from '../components/ui';
import { BookOpen, ClipboardList, Music, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Dashboard() {
  const { user, isAdmin, isTeacher } = useAuth();

  const cards = [];

  if (isAdmin) {
    cards.push(
      { to: '/admin/users', icon: TrendingUp, label: 'Quản lý Users', desc: 'Xem và quản lý tài khoản' },
      { to: '/admin/courses', icon: BookOpen, label: 'Khóa học', desc: 'Quản lý khóa học' },
      { to: '/admin/finance', icon: Music, label: 'Tài chính', desc: 'Thống kê doanh thu' },
    );
  } else if (isTeacher) {
    cards.push(
      { to: '/teacher/classes', icon: BookOpen, label: 'Lớp đang dạy', desc: 'Xem các lớp bạn phụ trách' },
      { to: '/teacher/assignments', icon: ClipboardList, label: 'Bài tập', desc: 'Quản lý bài tập' },
    );
  } else {
    cards.push(
      { to: '/student/courses', icon: BookOpen, label: 'Khóa học của tôi', desc: 'Xem các lớp đang học' },
      { to: '/student/assignments', icon: ClipboardList, label: 'Bài tập', desc: 'Xem bài tập được giao' },
    );
  }

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Xin chào, {user?.name} 👋</h1>
        <p className="text-gray-500 mt-1">Chào mừng bạn quay lại!</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => (
          <Link key={card.to} to={card.to}>
            <Card hover className="p-6 group">
              <card.icon className="w-8 h-8 text-primary mb-3 group-hover:scale-110 transition-transform" />
              <h3 className="font-semibold text-gray-900">{card.label}</h3>
              <p className="text-sm text-gray-500 mt-1">{card.desc}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
