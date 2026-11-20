import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Brand from './Brand.jsx';
import PageTransition from './PageTransition.jsx';
import authMusicIllustration from '../../assets/illustrations/auth-music-illustration.svg';

export default function AuthLayout({ title, description, children }) {
  return <div className="min-h-dvh grid lg:grid-cols-[.85fr_1.15fr] bg-background">
    <aside className="hidden lg:flex flex-col min-w-0 border-r border-border px-8 xl:px-12 py-10 bg-background">
      <Link to="/" className="self-start" aria-label="DAT music center — Trang chủ"><Brand /></Link>
      <div className="mt-12 xl:mt-14"><p className="eyebrow !mb-5">Dành thời gian cho âm nhạc</p><p className="editorial-heading text-4xl xl:text-5xl max-w-sm text-slate-900">Mỗi ngày,<br />một giai điệu mới.</p><p className="text-sm text-slate-600 mt-5 max-w-sm leading-relaxed">Trở lại bài học của bạn, tìm cảm hứng và tiếp tục hành trình với guitar.</p></div>
      <div className="flex-1 flex items-center justify-center py-7"><img src={authMusicIllustration} width="600" height="480" alt="" className="w-full max-w-[440px] h-auto object-contain" /></div>
      <span className="text-[11px] text-slate-500">DAT music center · Học theo nhịp của bạn</span>
    </aside>
    <main className="flex flex-col min-w-0 px-5 sm:px-10 py-7 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3"><Link to="/" className="lg:hidden" aria-label="DAT music center — Trang chủ"><Brand /></Link><Link to="/" className="inline-flex items-center gap-2 text-xs text-slate-500 hover:text-primary lg:ml-auto py-2"><ArrowLeft size={15} />Về trang chủ</Link></div>
      <div className="flex-1 flex items-center justify-center py-10 sm:py-12"><PageTransition className="w-full max-w-[380px]"><p className="eyebrow">Tài khoản DAT music center</p><h1 className="page-heading">{title}</h1>{description && <p className="text-sm text-slate-500 mt-3 mb-8">{description}</p>}<div className="mt-7">{children}</div></PageTransition></div>
      <p className="text-[11px] text-slate-500 text-center">© {new Date().getFullYear()} DAT music center</p>
    </main>
  </div>;
}
