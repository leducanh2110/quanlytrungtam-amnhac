import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, X } from 'lucide-react';
import { useAuth } from '../../auth/context.js';
const Messenger = lazy(() => import('../pages/Messenger.jsx'));

export default function FloatingChat() {
  const { isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const panel = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => panel.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const launcherClass = 'flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-lg hover:bg-primary-dark transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary';

  return <div className="fixed right-4 sm:right-6 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40" data-chat-widget onKeyDown={event => {
    if (event.key === 'Escape' && open && !document.querySelector('[data-modal-layer]')) {
      event.preventDefault(); event.stopPropagation(); close();
    }
  }}>
    {isAdmin ? <Link to="/consultations" aria-label="Mở hộp thư tin nhắn" title="Tin nhắn" className={launcherClass}><MessageCircle size={25} strokeWidth={1.7} /></Link> : <>
      {open && <section ref={panel} id={id} role="dialog" aria-labelledby={`${id}-title`} tabIndex={-1} className="absolute right-0 bottom-[72px] flex flex-col w-[380px] max-w-[calc(100vw-2rem)] h-[560px] max-h-[calc(100dvh-116px-env(safe-area-inset-bottom))] min-h-0 overflow-hidden rounded-xl border border-border bg-white shadow-xl outline-none modal-enter">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div><h2 id={`${id}-title`} className="text-sm font-semibold">Nhắn tin với admin</h2><p className="text-xs text-slate-500 mt-0.5">DAT Music Center</p></div>
          <button type="button" aria-label="Đóng cửa sổ chat" onClick={close} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-surface-muted"><X size={20} /></button>
        </header>
        <div className="flex-1 min-h-0"><Suspense fallback={<p role="status" className="p-4 text-sm text-slate-500">Đang mở trò chuyện...</p>}><Messenger embedded /></Suspense></div>
      </section>}
      <button ref={trigger} type="button" aria-label={open ? 'Thu gọn trò chuyện' : 'Mở chat với admin'} aria-expanded={open} aria-controls={id} onClick={() => open ? close() : setOpen(true)} title={open ? 'Thu gọn trò chuyện' : 'Nhắn tin với admin'} className={launcherClass}>{open ? <X size={25} strokeWidth={1.7} /> : <MessageCircle size={25} strokeWidth={1.7} />}</button>
    </>}
  </div>;
}
