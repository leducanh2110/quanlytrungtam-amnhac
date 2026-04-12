import { Link, useLocation } from 'react-router-dom';
import { Outlet } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { Guitar, Menu, X, ShoppingCart } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../ui';

export default function PublicLayout() {
  const { isAuthenticated, user, logout } = useAuth();
  const { totalItems, setIsCartOpen } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  const navLinks = [
    { to: '/', label: 'Trang chủ' },
    { to: '/courses', label: 'Khóa học' },
    { to: '/shop', label: 'Cửa hàng' },
  ];

  return (
    <div className="min-h-screen flex flex-col pt-[64px]">
      {/* Navbar fixed ở trên */}
      <nav className="bg-white border-b border-gray-200 fixed top-0 w-full z-40 h-[64px]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full">
          <div className="flex items-center justify-between h-full">
            {/* Logo */}
            <Link to="/" className="flex items-center gap-2 text-gray-900 font-semibold text-lg">
              <Guitar className="w-6 h-6 text-primary" />
              <span>Guitar Center</span>
            </Link>

            {/* Desktop Nav */}
            <div className="hidden md:flex items-center gap-4">
              {navLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    location.pathname === link.to
                      ? 'text-primary bg-blue-50'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </div>

            {/* Right side interactions */}
            <div className="flex items-center gap-4">
               <button 
                 onClick={() => setIsCartOpen(true)}
                 className="relative p-2 text-gray-500 hover:text-primary transition-colors focus:outline-none cursor-pointer"
               >
                 <ShoppingCart className="w-6 h-6" />
                 {totalItems > 0 && (
                   <span className="absolute top-0 right-0 inline-flex items-center justify-center px-1.5 py-0.5 text-xs font-bold leading-none text-white transform translate-x-1/4 -translate-y-1/4 bg-red-600 rounded-full">
                     {totalItems}
                   </span>
                 )}
               </button>

              <div className="hidden md:flex items-center gap-2">
                {isAuthenticated ? (
                  <div className="flex items-center gap-2">
                    <Link to="/dashboard" className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-100 transition-colors">
                      <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-sm">
                         {user?.name?.charAt(0)?.toUpperCase()}
                      </div>
                      <span className="text-sm font-medium text-gray-700 hidden sm:block">{user?.name}</span>
                    </Link>
                    <button 
                      onClick={() => { if(window.confirm('Bạn muốn đăng xuất?')) logout() }}
                      className="ml-2 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    >
                      Đăng xuất
                    </button>
                  </div>
                ) : (
                  <>
                    <Link to="/login">
                      <Button variant="ghost" size="sm">Đăng nhập</Button>
                    </Link>
                    <Link to="/register">
                      <Button size="sm">Đăng ký</Button>
                    </Link>
                  </>
                )}
              </div>

              {/* Mobile Menu Button */}
              <button className="md:hidden p-2 text-gray-600 hover:bg-gray-100 rounded-lg" onClick={() => setMenuOpen(!menuOpen)}>
                {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Menu */}
        {menuOpen && (
          <div className="md:hidden border-t border-gray-100 bg-white shadow-lg animate-fadeIn">
            <div className="px-4 py-3 space-y-1">
              {navLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={() => setMenuOpen(false)}
                  className="block px-3 py-2 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-50"
                >
                  {link.label}
                </Link>
              ))}
              <div className="pt-2 border-t border-gray-100 space-y-2 mt-2">
                {isAuthenticated ? (
                  <>
                    <Link to="/dashboard" onClick={() => setMenuOpen(false)} className="block">
                      <Button className="w-full" size="sm">Dashboard</Button>
                    </Link>
                    <button onClick={() => { logout(); setMenuOpen(false); }} className="w-full text-center mt-2 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg">
                      Đăng xuất
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/login" onClick={() => setMenuOpen(false)} className="block">
                      <Button variant="outline" className="w-full" size="sm">Đăng nhập</Button>
                    </Link>
                    <Link to="/register" onClick={() => setMenuOpen(false)} className="block">
                      <Button className="w-full" size="sm">Đăng ký</Button>
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </nav>

      {/* Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-gray-200 mt-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-gray-500">
              <Guitar className="w-5 h-5" />
              <span className="text-sm">© 2026 Guitar Center. All rights reserved.</span>
            </div>
            <div className="flex gap-6 text-sm text-gray-500">
              <a href="#" className="hover:text-gray-700 transition-colors">Về chúng tôi</a>
              <a href="#" className="hover:text-gray-700 transition-colors">Liên hệ</a>
              <a href="#" className="hover:text-gray-700 transition-colors">Chính sách</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
