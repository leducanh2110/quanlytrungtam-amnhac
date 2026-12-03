import { useEffect, useRef, useState, useId } from 'react';
import { Link } from 'react-router-dom';
import { LogOut, UserRound, ChevronDown } from 'lucide-react';
import { useAuth } from '../context.js';
import { studentNavigation } from '../studentNavigation.js';
import LogoutConfirmation from './LogoutConfirmation.jsx';

export default function AccountMenu() {
  const auth = useAuth();
  const { user, isCustomer, accessLoading, accessError, refreshLearningAccess, logout } = auth;
  const [open, setOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const keydown = event => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', keydown); };
  }, [open]);
  const links = isCustomer ? studentNavigation(auth, true).map(item => [item.to, item.label]) : [[user?.role === 'admin' ? '/dashboard' : '/teacher/materials', user?.role === 'admin' ? 'Quản trị trung tâm' : 'Không gian giảng dạy'], ['/consultations', user?.role === 'admin' ? 'Tin nhắn' : 'Nhắn tin với admin'], ['/profile', 'Hồ sơ tài khoản']];
  return <div className="relative" ref={root}>
    <button ref={trigger} type="button" aria-label="Mở menu tài khoản" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)} className="icon-motion flex items-center gap-2 p-1.5 rounded-lg hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-primary/25">
      <span className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center overflow-hidden font-semibold">{user?.avatar ? <img src={user.avatar} alt="" className="w-full h-full object-cover" /> : user?.name?.charAt(0)?.toUpperCase() || <UserRound className="w-5 h-5" />}</span><ChevronDown className="hidden sm:block w-4 h-4 text-slate-500" />
    </button>
    {open && <div id={id} className="popover-enter absolute right-0 top-full mt-2 w-64 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg p-2 z-50">
      <div className="border-b border-slate-100 px-3 py-3 mb-1"><p className="font-semibold truncate">{user?.name}</p><p className="text-xs text-slate-500 truncate">{user?.email}</p><p className="mt-1 text-xs text-primary">{{ guest: 'Khách', student: 'Học viên', teacher: 'Giảng viên', admin: 'Admin' }[user?.role]}</p></div>
      {isCustomer && accessLoading && <p role="status" className="px-3 py-2 text-xs text-slate-500">Đang kiểm tra đăng ký...</p>}
      {isCustomer && accessError && <div className="p-3 text-xs text-red-700"><p>{accessError}</p><button type="button" className="underline mt-1" onClick={refreshLearningAccess}>Kiểm tra lại</button></div>}
      <nav aria-label="Liên kết tài khoản">{links.map(([to, label]) => <Link key={to} to={to} onClick={() => setOpen(false)} className="nav-motion block px-3 py-2.5 rounded-lg text-sm text-slate-700 hover:bg-blue-50 hover:text-blue-700">{label}</Link>)}</nav>
      <button type="button" className="mt-1 border-t border-slate-100 w-full px-3 py-3 flex items-center gap-2 text-sm text-red-600" onClick={() => {
        setOpen(false);
        trigger.current?.focus();
        setLogoutOpen(true);
      }}><LogOut className="w-4 h-4" />Đăng xuất</button>
    </div>}
    <LogoutConfirmation isOpen={logoutOpen} onClose={() => setLogoutOpen(false)} onConfirm={() => { setLogoutOpen(false); logout(); }} user={user} />
  </div>;
}
