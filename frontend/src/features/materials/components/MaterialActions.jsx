import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Eye, FileText } from 'lucide-react';
import { Button, Modal } from '../../../components/ui/index.jsx';
import { materialService } from '../api/material.js';
import { downloadMaterial, materialError } from '../api/download.js';

function DownloadAction({ material, disabled = false, compact = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const download = async () => {
    setBusy(true); setError(null);
    try { await downloadMaterial(material); }
    catch (err) { setError(await materialError(err, 'Không thể tải tài liệu. Vui lòng thử lại.')); }
    finally { setBusy(false); }
  };
  return <div className="min-w-0">
    <Button size="sm" variant="secondary" onClick={download} disabled={disabled} loading={busy} aria-label={`Tải xuống: ${material.title}`} title="Tải xuống">
      <Download className="w-4 h-4" />{!compact && 'Tải xuống'}
    </Button>
    {error && <p role="alert" className="mt-2 text-sm text-red-600 max-w-64">{error.message} {error.paymentPath && <Link className="underline" to={error.paymentPath}>Thanh toán học phí</Link>}</p>}
  </div>;
}

function MaterialReader({ material }) {
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState({ loading: true });
  useEffect(() => {
    const controller = new AbortController();
    let active = true, objectUrl;
    const revoke = () => { if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = undefined; } };
    const fail = async error => {
      const detail = await materialError(error);
      if (!active) return;
      revoke();
      setView({ error: detail, blocked: [401, 403, 404].includes(error.response?.status) });
    };
    materialService.preview(material._id, { signal: controller.signal }).then(({ data }) => {
      if (!active || controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(data);
      setView({ url: objectUrl, mime: data.type });
    }).catch(error => { if (!controller.signal.aborted) fail(error); });
    // Recheck enrollment and monthly tuition while the reader remains open.
    const check = async () => {
      try { await materialService.getById(material._id, { signal: controller.signal }); }
      catch (error) { if (!controller.signal.aborted && [401, 403, 404].includes(error.response?.status)) { controller.abort(); fail(error); } }
    };
    const timer = setInterval(check, 15000);
    window.addEventListener('focus', check);
    return () => { active = false; controller.abort(); clearInterval(timer); window.removeEventListener('focus', check); revoke(); };
  }, [material._id, attempt]);

  const mediaError = () => setView(current => ({ ...current, playbackError: true }));
  const retry = () => { setView({ loading: true }); setAttempt(value => value + 1); };
  const kind = view.mime === 'application/pdf' ? 'pdf' : view.mime?.split('/')[0];
  return <div className="space-y-4" data-material-reader>
    {material.description && <p className="text-sm text-slate-600">{material.description}</p>}
    <div className="flex flex-wrap gap-3 items-center justify-between">
      <p className="text-sm text-slate-500 break-all min-w-0">{material.originalName || material.title}</p>
      <DownloadAction material={material} disabled={view.blocked} />
    </div>
    {view.loading ? <p role="status" className="py-16 text-center text-slate-500">Đang mở tài liệu...</p> : view.error ? <div role="alert" className="p-5 rounded-xl bg-amber-50 text-amber-900 space-y-3">
      <p>{view.error.message}</p>
      {view.error.paymentPath && <Link className="block underline" to={view.error.paymentPath}>Xem & thanh toán học phí</Link>}
      {!view.blocked && <Button size="sm" variant="secondary" onClick={retry}>Thử mở lại</Button>}
    </div> : <>
      {kind === 'pdf' && <iframe tabIndex={0} title={`Xem tài liệu: ${material.title}`} src={view.url} className="w-full h-[65dvh] min-h-64 rounded-xl border border-slate-200 bg-slate-100" />}
      {kind === 'image' && !view.playbackError && <div className="rounded-xl bg-slate-100 p-2"><img src={view.url} alt={material.title} onError={mediaError} className="mx-auto max-h-[65dvh] object-contain" /></div>}
      {kind === 'audio' && !view.playbackError && <div className="rounded-xl bg-slate-50 p-4 sm:p-8"><audio tabIndex={0} aria-label={`Nghe tài liệu: ${material.title}`} controls preload="metadata" src={view.url} onError={mediaError} className="w-full" /></div>}
      {kind === 'video' && !view.playbackError && <video tabIndex={0} aria-label={`Xem video: ${material.title}`} controls playsInline preload="metadata" src={view.url} onError={mediaError} className="w-full max-h-[65dvh] rounded-xl bg-black" />}
      {(view.playbackError || !['pdf', 'image', 'audio', 'video'].includes(kind)) && <p role="alert" className="p-5 rounded-xl bg-amber-50 text-amber-900">Trình duyệt chưa hỗ trợ xem file này. Hãy chọn Tải xuống để mở trên thiết bị.</p>}
      {kind === 'pdf' && <p className="text-xs text-slate-500">Nếu thiết bị không hiển thị PDF, hãy chọn Tải xuống để mở bằng ứng dụng đọc PDF.</p>}
    </>}
  </div>;
}

export default function MaterialActions({ material, compact = false }) {
  const [open, setOpen] = useState(false);
  return <div className="flex flex-wrap items-start gap-2">
    <Button size="sm" variant="outline" onClick={() => setOpen(true)} aria-label={`Xem trực tiếp: ${material.title}`} title="Xem trực tiếp"><Eye className="w-4 h-4" />{!compact && 'Xem trực tiếp'}</Button>
    <DownloadAction material={material} compact={compact} />
    <Modal isOpen={open} onClose={() => setOpen(false)} title={material.title} size="xl"><MaterialReader key={material._id} material={material} /></Modal>
  </div>;
}

export function CourseMaterials({ courseId }) {
  const [state, setState] = useState({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    materialService.getByCourse(courseId).then(({ data }) => { if (active) setState({ materials: data.materials || [] }); })
      .catch(async error => { const detail = await materialError(error); if (active) setState({ error: detail }); });
    return () => { active = false; };
  }, [courseId, attempt]);
  return <section aria-label="Tài liệu khóa học" className="space-y-3 border-t border-slate-200 pt-5">
    <h3 className="font-semibold flex items-center gap-2"><FileText className="w-5 h-5 text-blue-600" />Tài liệu khóa học</h3>
    {state.loading ? <p role="status">Đang tải tài liệu...</p> : state.error ? <div role="alert" className="text-red-600"><p>{state.error.message}</p><Button size="sm" variant="secondary" onClick={() => { setState({ loading: true }); setAttempt(value => value + 1); }}>Tải lại tài liệu</Button></div> : !state.materials.length ? <p className="text-sm text-slate-500">Giảng viên chưa đăng tài liệu cho khóa học này.</p> : state.materials.map(material => <div key={material._id} className="rounded-xl border border-slate-200 p-4 space-y-3">
      <p className="font-medium break-words">{material.title}</p><MaterialActions material={material} />
    </div>)}
  </section>;
}
