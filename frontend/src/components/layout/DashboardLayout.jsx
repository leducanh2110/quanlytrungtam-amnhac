import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/context.js';
import {
  LayoutDashboard, BookOpen, Users, GraduationCap,
  FileText, LogOut,
  ChevronLeft, Menu, ClipboardList, FolderOpen,
  UserCircle, MessagesSquare, Tags, X, Building2
} from 'lucide-react';
import { Fragment, useState, useEffect, useRef } from 'react';
import Brand from './Brand.jsx';
import SEO from '../SEO.jsx';
import PageTransition from './PageTransition.jsx';
import AccountMenu from '../../features/auth/components/AccountMenu.jsx';
import LogoutConfirmation from '../../features/auth/components/LogoutConfirmation.jsx';
import MonthlyFeeBanner from '../../features/tuition/components/MonthlyFeeBanner.jsx';
import { studentNavigation } from '../../features/auth/studentNavigation.js';

export default function DashboardLayout() {
  const auth = useAuth();
  const { user, logout, isAdmin, isTeacher, isGuest, hasLiveLearning } = auth;
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const menuTrigger = useRef(null);
  const sidebar = useRef(null);
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const update = event => setDesktop(event.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (desktop || !mobileOpen) return;
    const previous = document.body.style.overflow;
    const previousFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => sidebar.current?.querySelector('a,button')?.focus());
    const keydown = event => {
      if (event.key === 'Escape') { event.preventDefault(); setMobileOpen(false); }
      if (event.key !== 'Tab') return;
      const targets = [...sidebar.current.querySelectorAll('a[href],button:not(:disabled)')].filter(node => node.getClientRects().length);
      if (event.shiftKey && document.activeElement === targets[0]) { event.preventDefault(); targets.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === targets.at(-1)) { event.preventDefault(); targets[0]?.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', keydown);
      document.body.style.overflow = previous;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [desktop, mobileOpen]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // Menu items theo role
  const menuItems = [];

  // Common
  if (isAdmin || isTeacher) menuItems.push({ to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' });

  if (isAdmin) {
    menuItems.push(
      { to: '/admin/users', icon: Users, label: 'Quản lý người dùng' },
      { to: '/admin/courses', icon: BookOpen, label: 'Quản lý Khóa học' },
      { to: '/admin/lectures', icon: FolderOpen, label: 'Quản lý bài giảng' },
      { to: '/admin/coupons', icon: Tags, label: 'Mã giảm giá' },
      { to: '/admin/tabs', icon: FileText, label: 'Bán tab & bản nhạc' },
      { to: '/admin/classes', icon: GraduationCap, label: 'Quản lý Lớp học' },
      { to: '/admin/enrollments', icon: FileText, label: 'Đăng ký & thanh toán' },
      { to: '/admin/payment-operations', icon: ClipboardList, label: 'Đối soát thanh toán' },
      { to: '/admin/tuition', icon: ClipboardList, label: 'Quản lý học phí' },
      { to: '/admin/materials', icon: FolderOpen, label: 'Kho tài liệu' },
      { to: '/admin/about', icon: Building2, label: 'Trang About us' },

    );
  }

  if (isTeacher) {
    menuItems.push(
      { to: '/teacher/classes', icon: GraduationCap, label: 'Lớp đang dạy' },
      { to: '/teacher/assignments', icon: ClipboardList, label: 'Bài tập' },
      { to: '/teacher/materials', icon: FolderOpen, label: 'Kho tài liệu' },
    );
  }

  if (!isAdmin && !isTeacher) menuItems.push(...studentNavigation(auth));
  else menuItems.push({ to: '/consultations', icon: MessagesSquare, label: isAdmin ? 'Tin nhắn' : 'Nhắn tin với admin' }, { to: '/profile', icon: UserCircle, label: 'Hồ sơ' });

  const sectionLabels = isAdmin ? { '/dashboard': 'Tổng quan', '/admin/users': 'Điều hành', '/admin/coupons': 'Kinh doanh', '/admin/classes': 'Đào tạo', '/admin/about': 'Website', '/consultations': 'Kết nối' } : isTeacher ? { '/dashboard': 'Tổng quan', '/teacher/classes': 'Giảng dạy', '/consultations': 'Kết nối' } : { '/dashboard': 'Không gian của bạn', '/consultations': 'Kết nối' };

  return (
    <div className="min-h-screen flex bg-background">
      <SEO title={`${menuItems.find(item => item.to === location.pathname)?.label || 'Dashboard'} | DAT music center`} />
      {/* Sidebar */}
      {mobileOpen && <button type="button" aria-label="Đóng menu điều hướng" className="fixed inset-0 z-30 bg-slate-950/40 md:hidden" onClick={() => setMobileOpen(false)} />}
      <aside ref={sidebar} role={!desktop && mobileOpen ? 'dialog' : undefined} aria-modal={!desktop && mobileOpen || undefined} aria-label="Menu tài khoản" inert={!desktop && !mobileOpen} className={`w-60 ${collapsed ? 'md:w-16' : 'md:w-60'} ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0 bg-surface-muted border-r border-border flex flex-col transition-all duration-200 fixed inset-y-0 left-0 z-40`}>
        {/* Logo */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-border">
          {(
            <Link to="/" className={`flex items-center gap-2 text-gray-900 font-semibold ${collapsed ? 'md:hidden' : ''}`}>
              <Brand />
            </Link>
          )}
          <button
            type="button" aria-label={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
            onClick={() => setCollapsed(!collapsed)}
            className="hidden md:block p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
          >
            {collapsed ? <Menu className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button type="button" aria-label="Đóng menu" className="md:hidden p-2" onClick={() => setMobileOpen(false)}><X className="w-5 h-5" /></button>
        </div>

        {/* Nav Items */}
        <nav className="flex-1 py-5 px-3 space-y-1 overflow-y-auto">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.to;
            return (
              <Fragment key={item.to}>
              {sectionLabels[item.to] && <p className={`px-3 pt-5 first:pt-0 pb-1.5 text-[9px] font-semibold uppercase tracking-[.18em] text-slate-500 ${collapsed ? 'md:hidden' : ''}`}>{sectionLabels[item.to]}</p>}
              <Link
                key={item.to}
                to={item.to}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setMobileOpen(false)}
                className={`nav-motion flex items-center gap-3 px-3 py-2.5 min-h-10 rounded-md text-[13px] font-medium
                  ${isActive
                    ? 'bg-white border border-border text-primary'
                    : 'border border-transparent text-gray-600 hover:bg-white/70 hover:text-gray-900'
                  }`}
                title={collapsed ? item.label : ''}
              >
                <Icon className="w-[17px] h-[17px] shrink-0" strokeWidth={1.6} />
                <span className={collapsed ? 'md:hidden' : ''}>{item.label}</span>
              </Link>
              </Fragment>
            );
          })}
        </nav>

        {/* Logout */}
        <div className="p-3 border-t border-border">
          <button
            onClick={() => {
              if (!desktop) {
                setMobileOpen(false);
                requestAnimationFrame(() => { menuTrigger.current?.focus(); setLogoutOpen(true); });
              } else setLogoutOpen(true);
            }}
            className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 transition-colors w-full cursor-pointer"
            title={collapsed ? 'Đăng xuất' : ''}
          >
            <LogOut className="w-[18px] h-[18px] shrink-0" />
            <span className={collapsed ? 'md:hidden' : ''}>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div inert={!desktop && mobileOpen} className={`flex-1 min-w-0 ${collapsed ? 'md:ml-16' : 'md:ml-60'} transition-all duration-200`}>
        {/* Header */}
        <header className="h-16 bg-background border-b border-border flex items-center justify-between px-4 sm:px-7 sticky top-0 z-20">
          <div className="flex items-center gap-3"><button ref={menuTrigger} type="button" aria-label="Mở menu điều hướng" aria-expanded={mobileOpen} className="md:hidden p-2 rounded-lg hover:bg-slate-100" onClick={() => setMobileOpen(true)}><Menu className="w-5 h-5" /></button><p className="hidden sm:block font-medium text-xs text-slate-500">{menuItems.find(item => item.to === location.pathname)?.label || 'Không gian học tập'}</p></div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium text-gray-900">{user?.name}</p>
              <p className="text-xs text-gray-500 capitalize">{isAdmin ? 'Admin' : isTeacher ? 'Giảng viên' : isGuest ? 'Khách' : 'Học viên'}</p>
            </div>
            <AccountMenu key={location.pathname} />
          </div>
        </header>

        {/* Page Content */}
        <main className="workspace-main p-4 sm:p-6 lg:px-9 lg:py-8 mx-auto">
          {!isAdmin && !isTeacher && hasLiveLearning && <MonthlyFeeBanner />}
          <PageTransition><Outlet /></PageTransition>
        </main>
      </div>
      <LogoutConfirmation isOpen={logoutOpen} onClose={() => setLogoutOpen(false)} onConfirm={handleLogout} user={user} />
    </div>
  );
}
