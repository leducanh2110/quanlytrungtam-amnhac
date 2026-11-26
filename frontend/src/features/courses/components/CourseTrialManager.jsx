import { useCallback, useEffect, useRef, useState } from 'react';
import { PlayCircle, Trash2, Upload } from 'lucide-react';
import { Button, Card, Input, Modal } from '../../../components/ui/index.jsx';
import TrialVideoPlayer from './TrialVideoPlayer.jsx';
import { lectureService } from '../../lectures/api/lectures.js';
import useRemoteData from '../../../hooks/useRemoteData.js';

export default function CourseTrialManager({ courseId, disabled, onBusyChange }) {
  const [revision, setRevision] = useState(0);
  const [override, setOverride] = useState(null);
  const fetchTrial = useCallback(config => lectureService.adminTrial(courseId, config), [courseId]);
  const result = useRemoteData(`${courseId}:${revision}`, fetchTrial);
  const data = override || result.data;
  const trial = data?.trial;
  const [dialog, setDialog] = useState(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const uploadController = useRef(null);
  useEffect(() => () => uploadController.current?.abort(), []);
  const locked = busy || disabled;
  const refresh = () => { setOverride(null); setError(''); setRevision(value => value + 1); };
  const mutate = async (action, message) => {
    setBusy(true); onBusyChange(true); setError(''); setNotice('');
    try { const { data } = await action(); setOverride(data); setDialog(null); setNotice(message); }
    catch (err) { setError(err.code === 'ERR_CANCELED' ? 'Đã hủy tải lên. Hãy tải lại phần học thử để kiểm tra trước khi thử lại.' : err.response?.data?.message || 'Không thể lưu video học thử. Vui lòng thử lại.'); }
    finally { setBusy(false); onBusyChange(false); uploadController.current = null; }
  };
  const submit = event => {
    event.preventDefault();
    const file = event.currentTarget.elements.video.files[0];
    if (!file) { setError('Vui lòng chọn video học thử.'); return; }
    if (file.size > 500 * 1024 * 1024) { setError('Video học thử tối đa 500 MB.'); return; }
    const body = new FormData(); body.append('title', title); body.append('video', file);
    uploadController.current = new AbortController();
    mutate(() => lectureService.saveTrial(courseId, body, {
      signal: uploadController.current.signal,
      onUploadProgress: event => { if (event.total) setProgress(Math.min(99, Math.round(event.loaded / event.total * 100))); },
    }), 'Đã lưu video học thử. Mọi người có thể xem tại trang chi tiết khóa học.');
  };
  const openUpload = () => { setError(''); setNotice(''); setTitle(trial?.title || 'Video học thử'); setProgress(0); setDialog('upload'); };
  return <Card className="p-5 sm:p-6 space-y-4" data-course-trial>
    <div className="flex flex-wrap justify-between gap-4">
      <div className="min-w-0 flex-1 basis-64"><h2 className="text-xl font-semibold flex items-center gap-2"><PlayCircle className="w-6 h-6 shrink-0 text-primary" />Video học thử</h2><p className="text-sm text-slate-500 mt-2">Một video công khai cho khóa học này. Khách chưa đăng nhập cũng xem được trên trang chi tiết khóa học.</p></div>
      <div className="flex flex-wrap gap-2 items-start">
        {trial && <><Button variant="secondary" disabled={locked} onClick={() => setDialog('preview')}>Xem video học thử</Button><Button variant="ghost" disabled={locked} aria-label="Gỡ video học thử" onClick={() => { setError(''); setDialog('delete'); }}><Trash2 className="w-4 h-4 text-red-500" /></Button></>}
        {data && <Button disabled={locked} onClick={openUpload}><Upload className="w-4 h-4" />{trial ? 'Thay video học thử' : 'Thêm video học thử'}</Button>}
      </div>
    </div>
    {result.loading && !data && <p role="status" className="text-sm text-slate-500">Đang tải video học thử...</p>}
    {result.error && !data && <p role="alert" className="text-red-600">{result.error}</p>}
    {trial ? <div className="border-t border-border pt-4 min-w-0"><p className="font-medium break-words">{trial.title}</p><p className="text-sm text-slate-500 break-all mt-1">{trial.originalName} · {(trial.size / 1024 / 1024).toFixed(1)} MB</p></div> : data && <p className="text-sm text-slate-500">Chưa có video học thử. Tải video lên để khách trải nghiệm trước khi đăng ký.</p>}
    {error && !dialog && <p role="alert" className="text-red-600">{error}</p>}
    {notice && <p role="status" className="text-primary">{notice}</p>}
    <Button size="sm" variant="ghost" disabled={locked || result.loading} onClick={refresh}>Tải lại phần học thử</Button>
    <Modal isOpen={dialog === 'upload'} onClose={() => { if (!busy) setDialog(null); }} title={trial ? 'Thay video học thử' : 'Thêm video học thử'}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-500">Video này sẽ được công khai cho mọi người xem tại trang chi tiết khóa học.</p>
        <Input label="Tên video học thử" name="title" required maxLength={150} disabled={busy} value={title} onChange={event => setTitle(event.target.value)} />
        <div className="space-y-2"><label htmlFor="trial-video-file" className="block text-sm font-medium">File video học thử</label><input id="trial-video-file" name="video" type="file" required disabled={busy} accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime" className="block w-full min-w-0 text-sm border border-border rounded-lg p-3" /><p className="text-xs text-slate-500">MP4, WebM hoặc MOV, tối đa 500 MB. Nên dùng MP4 (H.264/AAC) để xem trên nhiều thiết bị.</p></div>
        {busy && <div className="space-y-2"><progress aria-label="Tiến độ tải video học thử" value={progress} max={100} className="w-full accent-primary" /><p role="status" className="text-sm text-slate-500">{progress >= 99 ? 'Đang lưu video học thử...' : `Đang tải video: ${progress}%`}</p></div>}
        {error && <p role="alert" className="text-red-600">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" onClick={() => busy ? uploadController.current?.abort() : setDialog(null)}>{busy ? 'Hủy tải lên' : 'Hủy'}</Button><Button type="submit" loading={busy}>Lưu video học thử</Button></div>
      </form>
    </Modal>
    <Modal isOpen={dialog === 'preview'} onClose={() => setDialog(null)} title={trial?.title} size="xl">{trial && <TrialVideoPlayer key={trial.url} trial={trial} />}</Modal>
    <Modal isOpen={dialog === 'delete'} onClose={() => { if (!busy) setDialog(null); }} title="Gỡ video học thử">
      <p>Gỡ video học thử khỏi trang chi tiết khóa học? Các bài giảng trong chương vẫn được giữ nguyên.</p>
      {error && <p role="alert" className="text-red-600 mt-3">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 mt-5"><Button variant="secondary" disabled={busy} onClick={() => setDialog(null)}>Hủy</Button><Button loading={busy} onClick={() => mutate(() => lectureService.deleteTrial(courseId), 'Đã gỡ video học thử.')}>Gỡ video</Button></div>
    </Modal>
  </Card>;
}
