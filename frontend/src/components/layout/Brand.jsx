import { Guitar } from 'lucide-react';
import { BRAND_NAME } from '../../config/branding.js';

export default function Brand({ compact = false, light = false }) {
  return <span className={`inline-flex items-center gap-2.5 ${light ? 'text-white' : 'text-slate-900'}`}>
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${light ? 'border-white/30' : 'border-primary/25 text-primary'}`}><Guitar size={21} strokeWidth={1.5} aria-hidden="true" /></span>
    {!compact && <span className="leading-tight"><span className="block text-[15px] font-semibold tracking-tight">{BRAND_NAME}</span><span className={`block mt-0.5 text-[9px] font-medium uppercase tracking-[.2em] ${light ? 'text-white/70' : 'text-slate-500'}`}>Music & learning</span></span>}
  </span>;
}
