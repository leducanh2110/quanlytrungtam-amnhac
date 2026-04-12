import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  LayoutDashboard, BookOpen, Users, GraduationCap,
  DollarSign, Package, FileText, Guitar, LogOut,
  ChevronLeft, Menu, ClipboardList, FolderOpen,
  UserCircle, ShoppingCart
} from 'lucide-react';
import { useState } from 'react';

export default function DashboardLayout() {
  const { user, logout, isAdmin, isTeacher } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Menu items theo role
  const menuItems = [];

  // Common
  menuItems.push({ to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' });

  if (isAdmin) {
    menuItems.push(
      { to: '/admin/users', icon: Users, label: 'Quản lý Users' },
      { to: '/admin/courses', icon: BookOpen, label: 'Quản lý Khóa học' },
      { to: '/admin/classes', icon: GraduationCap, label: 'Quản lý Lớp học' },
      { to: '/admin/products', icon: Package, label: 'Sản phẩm' },
      { to: '/admin/orders', icon: ShoppingCart, label: 'Đơn hàng' },
      { to: '/admin/materials', icon: FolderOpen, label: 'Kho tài liệu' },
      { to: '/admin/finance', icon: DollarSign, label: 'Tài chính' },
    );
  }

  if (isTeacher) {
    menuItems.push(
      { to: '/teacher/classes', icon: GraduationCap, label: 'Lớp đang dạy' },
      { to: '/teacher/assignments', icon: ClipboardList, label: 'Bài tập' },
      { to: '/teacher/materials', icon: FolderOpen, label: 'Kho tài liệu' },
    );
  }

  if (!isAdmin && !isTeacher) {
    // Student
    menuItems.push(
      { to: '/student/courses', icon: BookOpen, label: 'Khóa học của tôi' },
      { to: '/student/assignments', icon: ClipboardList, label: 'Bài tập' },
      { to: '/student/materials', icon: FolderOpen, label: 'Thư viện bài giảng' },
    );
  }

  menuItems.push({ to: '/profile', icon: UserCircle, label: 'Hồ sơ' });

  return (
    <div className="min-h-screen flex bg-gray-50">
      {/* Sidebar */}
      <aside className={`${collapsed ? 'w-16' : 'w-60'} bg-white border-r border-gray-200 flex flex-col transition-all duration-200 fixed inset-y-0 left-0 z-30`}>
        {/* Logo */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-gray-100">
          {!collapsed && (
            <Link to="/" className="flex items-center gap-2 text-gray-900 font-semibold">
              <Guitar className="w-5 h-5 text-primary" />
              <span className="text-sm">Guitar Center</span>
            </Link>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
          >
            {collapsed ? <Menu className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Nav Items */}
        <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150
                  ${isActive
                    ? 'bg-blue-50 text-primary'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                title={collapsed ? item.label : ''}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Logout */}
        <div className="p-2 border-t border-gray-100">
          <button
            onClick={() => {
              if (window.confirm('Bạn có chắc chắn muốn đăng xuất?')) {
                handleLogout();
              }
            }}
            className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 transition-colors w-full cursor-pointer"
            title={collapsed ? 'Đăng xuất' : ''}
          >
            <LogOut className="w-[18px] h-[18px] shrink-0" />
            {!collapsed && <span>Đăng xuất</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className={`flex-1 ${collapsed ? 'ml-16' : 'ml-60'} transition-all duration-200`}>
        {/* Header */}
        <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6 sticky top-0 z-20">
          <div />
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-sm font-medium text-gray-900">{user?.name}</p>
              <p className="text-xs text-gray-500 capitalize">{user?.role}</p>
            </div>
            <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-semibold">
              {user?.name?.charAt(0)?.toUpperCase()}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-6 animate-fadeIn">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
