import { Link, Outlet, useLocation } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { Menu, X, ShoppingCart, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../../features/auth/context.js';
import { useCart } from '../../features/cart/context.js';
import AccountMenu from '../../features/auth/components/AccountMenu.jsx';
import FloatingChat from '../../features/chat/components/FloatingChat.jsx';
import Brand from './Brand.jsx';
import PageTransition from './PageTransition.jsx';

export default function PublicShell() {
  const { isAuthenticated, isCustomer, hasEnrollment } = useAuth();
  const { items } = useCart();
  const { pathname } = useLocation();
  const [mobile, setMobile] = useState(false);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [pathname]);
  const links = [{ to: '/', text: 'Trang chủ' }, { to: '/courses', text: 'Khóa học' }, { to: '/activate', text: 'Kích hoạt khóa học' }, { to: '/tabs', text: 'Tab & bản nhạc' }, { to: '/about', text: 'About us' }];
  const accountHome = isCustomer && !hasEnrollment ? '/student/orders' : '/dashboard';
  return <div className="min-h-screen flex flex-col">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 bg-white p-3 rounded-lg">Đến nội dung chính</a>
    <header className="sticky top-0 z-40 bg-background border-b border-border">
      <div className="max-w-[82rem] mx-auto px-3 sm:px-8 h-[76px] flex items-center justify-between gap-1 min-[360px]:gap-3">
        <Link to="/" className="shrink-0" onClick={() => setMobile(false)} aria-label="DAT music center — Trang chủ"><Brand /></Link>
        <nav aria-label="Điều hướng chính" className="hidden lg:flex items-center gap-5 xl:gap-7">{links.map(link => {
          const active = link.to === '/' ? pathname === '/' : pathname.startsWith(link.to);
          return <Link key={link.to} to={link.to} aria-current={active ? 'page' : undefined} className={`public-nav-link relative py-7 text-[13px] font-medium transition-colors hover:text-primary ${active ? 'text-primary' : 'text-slate-600'}`}>{link.text}</Link>;
        })}</nav>
        <div className="flex items-center gap-1 sm:gap-3">
          <Link to="/cart" onClick={() => setMobile(false)} aria-label={`Giỏ hàng: ${items.length} khóa học`} className="icon-motion relative p-2.5 rounded-lg text-slate-600 hover:bg-slate-100"><ShoppingCart className="w-5 h-5" strokeWidth={1.6} />{!!items.length && <span className="absolute -top-0.5 -right-0.5 rounded-full bg-primary text-white text-[10px] min-w-4 h-4 text-center leading-4">{items.length}</span>}</Link>
          {isAuthenticated ? <AccountMenu key={pathname} /> : <div className="hidden sm:flex items-center gap-2 whitespace-nowrap">
            <Link to="/login" className="link-button !min-h-10 !px-4">Đăng nhập</Link>
            <Link to="/register" className="link-button link-button-secondary !min-h-10 !px-4">Đăng ký</Link>
          </div>}
          <button className="icon-motion lg:hidden p-2.5 rounded-lg hover:bg-slate-100" type="button" aria-label={mobile ? 'Đóng menu' : 'Mở menu'} aria-expanded={mobile} aria-controls="public-mobile-nav" onClick={() => setMobile(value => !value)}>{mobile ? <X size={21} /> : <Menu size={21} />}</button>
        </div>
      </div>
      {mobile && <nav id="public-mobile-nav" aria-label="Điều hướng trên điện thoại" className="menu-enter lg:hidden px-4 pb-4 pt-2 space-y-1 border-t border-border bg-background">{[...links, ...(isAuthenticated ? [{ to: accountHome, text: 'Tài khoản của tôi' }] : [])].map(link => <Link key={link.to} to={link.to} onClick={() => setMobile(false)} className={`nav-motion block rounded-lg px-3 py-3 text-sm ${pathname === link.to ? 'bg-primary-light text-primary font-medium' : 'text-slate-700 hover:bg-slate-100'}`}>{link.text}</Link>)}
        {!isAuthenticated && <div className="flex gap-3 border-t border-border pt-3 !mt-3">
          <Link to="/login" onClick={() => setMobile(false)} className="link-button flex-1">Đăng nhập</Link>
          <Link to="/register" onClick={() => setMobile(false)} className="link-button link-button-secondary flex-1">Đăng ký</Link>
        </div>}
      </nav>}
    </header>
    <main id="main-content" className="flex-1"><PageTransition><Outlet /></PageTransition></main>
    <footer className="border-t border-border bg-surface-muted">
      <div className="max-w-[82rem] mx-auto px-5 sm:px-8 py-12 sm:py-16 grid gap-10 sm:grid-cols-[1.4fr_1fr_1fr]">
        <div><Link to="/" aria-label="DAT music center — Trang chủ"><Brand /></Link><p className="text-sm text-slate-500 mt-5 max-w-xs leading-relaxed">Một nơi để bắt đầu.<br />Một hành trình để tiến bộ cùng âm nhạc.</p></div>
        <div><p className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-4">Khám phá</p><div className="flex flex-col gap-3 text-sm text-slate-700"><Link className="hover:text-primary" to="/courses">Các khóa học</Link><Link className="hover:text-primary" to="/tabs">Tab & bản nhạc</Link><Link className="hover:text-primary" to="/about">About us</Link><Link className="hover:text-primary" to="/contact">Nhắn tin với trung tâm</Link></div></div>
        <div><p className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-4">Dành cho bạn</p><div className="flex flex-col gap-3 text-sm text-slate-700"><Link className="hover:text-primary" to="/activate">Kích hoạt khóa học</Link><Link className="hover:text-primary" to={isAuthenticated ? accountHome : '/login'}>Tài khoản của tôi</Link><Link className="inline-flex items-center gap-1 hover:text-primary" to="/contact/request">Gửi yêu cầu tư vấn <ArrowUpRight size={14} /></Link></div></div>
      </div>
      <div className="max-w-[82rem] mx-auto px-5 sm:px-8 pb-6 text-xs text-slate-500 flex flex-wrap justify-between gap-2"><span>© {new Date().getFullYear()} DAT music center</span><span>Học theo nhịp của bạn.</span></div>
    </footer>
    {pathname !== '/contact' && <FloatingChat />}
  </div>;
}
