import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, FolderOpen, Pencil, PlayCircle, Plus, Trash2, Upload } from 'lucide-react';
import { Button, Card, Input, Modal, Select } from '../../../components/ui/index.jsx';
import LectureVideoPlayer from '../components/LectureVideoPlayer.jsx';
import { courseService } from '../../courses/api/course.js';
import { lectureService } from '../api/lectures.js';
import useRemoteData from '../../../hooks/useRemoteData.js';
import CourseTrialManager from '../../courses/components/CourseTrialManager.jsx';

function CurriculumEditor({ courseId, onBusyChange, disabled }) {
  const [revision, setRevision] = useState(0);
  const [override, setOverride] = useState(null);
  const fetchContent = useCallback(config => lectureService.adminContent(courseId, config), [courseId]);
  const result = useRemoteData(`${courseId}:${revision}`, fetchContent);
  const content = override || result.data;
  const [saving, setBusy] = useState(false);
  const busy = saving || disabled;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null);
  const [preview, setPreview] = useState(null);
  const [progress, setProgress] = useState(0);
  const uploading = busy && ['upload', 'replace'].includes(dialog?.kind);
  const uploadController = useRef(null);
  useEffect(() => () => { uploadController.current?.abort(); }, []);
  const refresh = () => { setOverride(null); setError(''); setRevision(value => value + 1); };
  const mutate = async (action, message, close = false) => {
    setBusy(true); onBusyChange(true); setError(''); setNotice('');
    try { const { data } = await action(); setOverride(data); if (close) setDialog(null); setNotice(message); }
    catch (err) { setError(err.code === 'ERR_CANCELED' ? 'Đã hủy tải lên. Hãy tải lại danh sách trước khi thử lại.' : err.response?.data?.message || err.response?.data?.errors?.[0]?.message || 'Không thể lưu bài giảng. Vui lòng thử lại.'); }
    finally { setBusy(false); onBusyChange(false); uploadController.current = null; }
  };
  const open = data => { setError(''); setNotice(''); setProgress(0); setDialog(data); };
  const submit = event => {
    event.preventDefault();
    if (dialog.kind === 'chapter') return mutate(() => dialog.id ? lectureService.renameChapter(courseId, dialog.id, dialog.title) : lectureService.addChapter(courseId, dialog.title), 'Đã lưu chương.', true);
    if (dialog.kind === 'edit') return mutate(() => lectureService.updateLesson(courseId, dialog.lesson._id, { title: dialog.title, chapterId: dialog.chapterId }), 'Đã cập nhật bài giảng.', true);
    const file = event.currentTarget.elements.video.files[0];
    if (!file) { setError('Vui lòng chọn video.'); return; }
    if (file.size > 500 * 1024 * 1024) { setError('Video tối đa 500 MB.'); return; }
    const data = new FormData(); data.append('video', file); if (dialog.kind === 'upload') data.append('title', dialog.title);
    uploadController.current = new AbortController();
    const config = { signal: uploadController.current.signal, onUploadProgress: event => { if (event.total) setProgress(Math.min(99, Math.round(event.loaded / event.total * 100))); } };
    mutate(() => dialog.kind === 'replace' ? lectureService.replace(courseId, dialog.lesson._id, data, config) : lectureService.upload(courseId, dialog.chapterId, data, config), 'Đã tải video và lưu bài giảng.', true);
  };
  if (result.loading && !content) return <p role="status">Đang tải cấu trúc bài giảng...</p>;
  if (result.error && !content) return <Card className="p-5"><p role="alert" className="text-red-600">{result.error}</p><Button variant="secondary" onClick={refresh}>Tải lại bài giảng</Button></Card>;
  if (!content) return null;
  const chapters = content.chapters.filter(chapter => chapter._id !== 'legacy');
  return <div className="space-y-5">
    <Card className="p-5 flex flex-wrap gap-4 items-center justify-between">
      <div className="min-w-0"><h2 className="text-xl font-semibold break-words flex items-start gap-2"><FolderOpen className="w-6 h-6 shrink-0 text-blue-600" />{content.title}</h2><p className="text-sm text-slate-500 mt-1">{chapters.length} chương · {content.totalLessons} bài giảng</p></div>
      <div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={busy} onClick={refresh}>Tải lại danh sách</Button><Button disabled={busy} onClick={() => open({ kind: 'chapter', title: '' })}><Plus className="w-4 h-4" />Thêm chương</Button></div>
    </Card>
    {error && !dialog && <p role="alert" className="text-red-600">{error}</p>}{notice && <p role="status" className="text-green-700">{notice}</p>}
    {!content.chapters.length && <Card className="p-10 text-center text-slate-500">Tạo chương đầu tiên, sau đó tải video bài giảng vào chương.</Card>}
    {content.chapters.map(chapter => <Card key={chapter._id} className="overflow-hidden" data-chapter-id={chapter._id}>
      <div className="bg-slate-50 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
        <h3 className="font-semibold flex items-start gap-2 min-w-0 break-words"><FolderOpen className="w-5 h-5 shrink-0 text-blue-600" />{chapter.title} <span className="text-slate-400 font-normal shrink-0">({chapter.lessons.length})</span></h3>
        {chapter._id !== 'legacy' && <div className="flex flex-wrap gap-1 items-center">
          <Button size="sm" variant="ghost" disabled={busy || chapters[0]?._id === chapter._id} aria-label={`Đưa chương lên: ${chapter.title}`} onClick={() => mutate(() => lectureService.moveChapter(courseId, chapter._id, 'up'), 'Đã sắp xếp chương.')}><ArrowUp className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" disabled={busy || chapters.at(-1)?._id === chapter._id} aria-label={`Đưa chương xuống: ${chapter.title}`} onClick={() => mutate(() => lectureService.moveChapter(courseId, chapter._id, 'down'), 'Đã sắp xếp chương.')}><ArrowDown className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" disabled={busy} aria-label={`Đổi tên chương: ${chapter.title}`} onClick={() => open({ kind: 'chapter', id: chapter._id, title: chapter.title })}><Pencil className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" disabled={busy || !!chapter.lessons.length} title={chapter.lessons.length ? 'Chuyển hoặc xóa bài giảng trước khi xóa chương' : 'Xóa chương'} aria-label={`Xóa chương: ${chapter.title}`} onClick={() => { if (confirm(`Xóa chương "${chapter.title}"?`)) mutate(() => lectureService.deleteChapter(courseId, chapter._id), 'Đã xóa chương.'); }}><Trash2 className="w-4 h-4 text-red-500" /></Button>
          <Button size="sm" disabled={busy} onClick={() => open({ kind: 'upload', chapterId: chapter._id, title: '' })} aria-label={`Thêm video vào: ${chapter.title}`}><Upload className="w-4 h-4" />Thêm video</Button>
        </div>}
      </div>
      {!chapter.lessons.length && <p className="p-5 text-sm text-slate-500">Chương chưa có video. Chọn Thêm video để tạo bài giảng.</p>}
      {chapter.lessons.map((lesson, index) => <div key={lesson._id} className="p-4 sm:p-5 flex flex-wrap gap-3 items-center justify-between border-b last:border-0 border-slate-100" data-lesson-id={lesson._id}>
        <div className="flex gap-3 items-start min-w-0 flex-1 basis-48"><PlayCircle className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" /><div className="min-w-0"><p className="font-medium break-words">{index + 1}. {lesson.title}</p><p className="text-xs text-slate-500 mt-1 break-all">{lesson.originalName || (lesson.videoUrl ? 'Video qua đường dẫn có sẵn' : 'Chưa có video')}{lesson.fileSize ? ` · ${(lesson.fileSize / 1024 / 1024).toFixed(1)} MB` : ''}</p></div></div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="secondary" disabled={busy} aria-label={`Xem bài giảng: ${lesson.title}`} onClick={() => setPreview(lesson)}>Xem thử</Button>
          <Button size="sm" variant="ghost" disabled={busy || !chapters.length} aria-label={`Sửa bài giảng: ${lesson.title}`} onClick={() => open({ kind: 'edit', lesson, title: lesson.title, chapterId: lesson.chapterId || chapters[0]?._id || '' })}><Pencil className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" disabled={busy} aria-label={`Thay video: ${lesson.title}`} onClick={() => open({ kind: 'replace', lesson })}><Upload className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" disabled={busy || index === 0} aria-label={`Đưa bài giảng lên: ${lesson.title}`} onClick={() => mutate(() => lectureService.moveLesson(courseId, lesson._id, 'up'), 'Đã sắp xếp bài giảng.')}><ArrowUp className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" disabled={busy || index === chapter.lessons.length - 1} aria-label={`Đưa bài giảng xuống: ${lesson.title}`} onClick={() => mutate(() => lectureService.moveLesson(courseId, lesson._id, 'down'), 'Đã sắp xếp bài giảng.')}><ArrowDown className="w-4 h-4" /></Button>
          <Button size="sm" variant="ghost" disabled={busy} aria-label={`Xóa bài giảng: ${lesson.title}`} onClick={() => { if (confirm(`Xóa bài giảng "${lesson.title}" và video tải lên?`)) mutate(() => lectureService.deleteLesson(courseId, lesson._id), 'Đã xóa bài giảng.'); }}><Trash2 className="w-4 h-4 text-red-500" /></Button>
        </div>
      </div>)}
    </Card>)}
    <Modal isOpen={!!dialog} onClose={() => { if (!busy) setDialog(null); }} title={dialog?.kind === 'chapter' ? dialog.id ? 'Đổi tên chương' : 'Tạo chương mới' : dialog?.kind === 'edit' ? 'Sửa bài giảng' : dialog?.kind === 'replace' ? 'Thay video bài giảng' : 'Thêm video bài giảng'}>
      {dialog && <form onSubmit={submit} className="space-y-4">
        {dialog.kind !== 'replace' && <Input label={dialog.kind === 'chapter' ? 'Tên chương' : 'Tên bài giảng'} name="title" required maxLength={150} disabled={busy} value={dialog.title} onChange={e => setDialog(current => ({ ...current, title: e.target.value }))} />}
        {['upload', 'edit'].includes(dialog.kind) && <Select label="Chương" name="chapterId" required disabled={busy} value={dialog.chapterId} onChange={e => setDialog(current => ({ ...current, chapterId: e.target.value }))} options={chapters.map(chapter => ({ value: chapter._id, label: chapter.title }))} />}
        {['upload', 'replace'].includes(dialog.kind) && <div className="space-y-2"><label htmlFor="lecture-video-file" className="block text-sm font-medium">Video bài giảng</label><input id="lecture-video-file" name="video" type="file" required disabled={busy} accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime" className="block w-full min-w-0 text-sm border border-slate-300 rounded-xl p-3" /><p className="text-xs text-slate-500">Tối đa 500 MB. Nên dùng MP4 (H.264/AAC) để học viên xem trên nhiều thiết bị.</p></div>}
        {uploading && <div className="space-y-2"><div role="progressbar" aria-label="Tiến độ tải video" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded-full bg-blue-100 overflow-hidden"><div style={{ width: `${progress}%` }} className="h-full bg-blue-600" /></div><p role="status" className="text-sm text-slate-500">{progress >= 99 ? 'Đang lưu bài giảng...' : `Đang tải video: ${progress}%`}</p></div>}
        {error && <p role="alert" className="text-red-600">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" onClick={() => { if (busy) uploadController.current?.abort(); else setDialog(null); }} disabled={busy && !uploading}>{busy ? 'Hủy tải lên' : 'Hủy'}</Button><Button type="submit" loading={busy}>{['upload', 'replace'].includes(dialog.kind) ? 'Tải video lên' : 'Lưu'}</Button></div>
      </form>}
    </Modal>
    <Modal isOpen={!!preview} onClose={() => setPreview(null)} title={preview?.title} size="xl">{preview && <LectureVideoPlayer key={preview._id} courseId={courseId} lesson={preview} admin />}</Modal>
  </div>;
}

export default function ManageLectures() {
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const fetchCourses = useCallback(config => courseService.getAll(undefined, config), []);
  const result = useRemoteData(String(revision), fetchCourses);
  const courses = (result.data || []).filter(course => course.onlineFormats?.includes('self_paced'));
  const courseId = params.get('course') || '';
  return <div className="space-y-6">
    <PageHeader title={<>Quản lý bài giảng</>} eyebrow={<>Khóa học / Chương / Video</>} description={<>Chọn khóa tự học, tạo các chương và tải video bài giảng vào từng chương.</>} />
    <Card className="p-5"><Select label="Chọn khóa học tự học" aria-label="Chọn khóa học tự học" disabled={busy || result.loading} value={courseId} onChange={e => setParams(e.target.value ? { course: e.target.value } : {})} options={[{ value: '', label: '-- Chọn khóa học --' }, ...courses.map(course => ({ value: course._id, label: course.title }))]} />{result.error && <div role="alert" className="mt-3 text-red-600"><p>{result.error}</p><Button variant="secondary" onClick={() => setRevision(value => value + 1)}>Tải lại khóa học</Button></div>}</Card>
    {courseId ? <><CourseTrialManager key={`trial:${courseId}`} courseId={courseId} disabled={busy} onBusyChange={setBusy} /><CurriculumEditor key={courseId} courseId={courseId} disabled={busy} onBusyChange={setBusy} /></> : result.loading ? <p role="status">Đang tải khóa học...</p> : <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {courses.map(course => <button key={course._id} onClick={() => setParams({ course: course._id })} className="p-5 bg-white rounded-lg border border-slate-200 text-left hover:border-blue-400 cursor-pointer space-y-3"><FolderOpen className="w-7 h-7 text-primary" /><span className="block text-lg font-semibold break-words">{course.title}</span><span className="text-sm text-blue-700">Quản lý chương và video →</span></button>)}
      {!result.loading && !result.error && !courses.length && <p className="text-slate-500">Chưa có khóa tự học. Hãy bật hình thức Video & tài liệu trong Quản lý khóa học trước.</p>}
    </div>}
  </div>;
}
