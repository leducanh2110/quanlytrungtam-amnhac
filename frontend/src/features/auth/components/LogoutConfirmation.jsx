import { LogOut, UserRound } from 'lucide-react';
import { Button, Modal } from '../../../components/ui/index.jsx';

export default function LogoutConfirmation({ isOpen, onClose, onConfirm, user }) {
  return <Modal isOpen={isOpen} onClose={onClose} size="sm" className="!rounded-2xl border border-border overflow-hidden" title={<span className="flex items-center gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary"><LogOut className="h-5 w-5" /></span><span>Đăng xuất tài khoản?</span></span>}>
    <div className="space-y-6" data-logout-confirmation>
      <p className="text-sm leading-relaxed text-slate-500">Bạn muốn kết thúc phiên đăng nhập này? Bạn có thể đăng nhập lại bất cứ lúc nào để tiếp tục.</p>
      <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-muted p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-light text-primary font-semibold" aria-hidden="true">{user?.avatar ? <img src={user.avatar} alt="" className="h-full w-full object-cover" /> : user?.name?.charAt(0)?.toUpperCase() || <UserRound className="h-5 w-5" />}</span>
        <div className="min-w-0"><p className="text-xs text-slate-500 mb-1">Đang đăng nhập</p><p className="font-semibold text-sm truncate">{user?.name || 'Tài khoản của bạn'}</p>{user?.email && <p className="text-xs text-slate-500 truncate mt-0.5">{user.email}</p>}</div>
      </div>
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 border-t border-border pt-5">
        <Button variant="secondary" onClick={onClose} className="w-full !rounded-xl">Ở lại</Button>
        <Button onClick={onConfirm} icon={LogOut} className="w-full !rounded-xl">Đăng xuất</Button>
      </div>
    </div>
  </Modal>;
}
