import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Plus, Pencil, Trash2, Eye, EyeOff, ExternalLink, RefreshCw } from 'lucide-react';
import { Badge, Button, Card, Input, Modal, Skeleton } from '../../../components/ui/index.jsx';
import PageHeader from '../../../components/layout/PageHeader.jsx';
import AboutImage from '../components/AboutImage.jsx';
import TeacherSelect from '../../users/components/TeacherSelect.jsx';
import useTeacherOptions from '../../users/hooks/useTeacherOptions.js';
import { aboutService } from '../api/about.js';

const message = error => error.response?.data?.errors?.[0]?.message || error.response?.data?.message || 'Không thể lưu nội dung. Vui lòng thử lại.';
const textAreaClass = 'block w-full mt-2 rounded-lg border border-border bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20';

function SettingsForm({ settings, onSaved, onBusyChange, disabled }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { register, handleSubmit, reset, formState: { isDirty } } = useForm({ values: settings, resetOptions: { keepDirtyValues: true } });
  const save = async values => {
    setBusy(true); onBusyChange(true); setError('');
    try { const { data } = await aboutService.settings(values); reset(data); onSaved(data); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); onBusyChange(false); }
  };
  return <Card className="p-5 sm:p-6"><form onSubmit={handleSubmit(save)} className="space-y-5">
    <div><h2 className="text-lg font-semibold">Nội dung giới thiệu</h2><p className="text-xs text-slate-500 mt-1">Nội dung được cập nhật trên About us sau khi lưu. Bạn có thể xuống dòng trong phần giới thiệu.</p></div>
    <fieldset disabled={busy || disabled} className="grid lg:grid-cols-2 gap-5">
      <div className="space-y-4"><Input label="Tiêu đề giới thiệu trung tâm" aria-label="Tiêu đề giới thiệu trung tâm" required maxLength={160} {...register('headline')} /><label className="block text-sm font-medium">Giới thiệu về trung tâm<textarea aria-label="Giới thiệu về trung tâm" rows={7} maxLength={6000} className={textAreaClass} {...register('introduction')} /></label></div>
      <div className="space-y-4"><Input label="Tiêu đề đội ngũ giảng viên" aria-label="Tiêu đề đội ngũ giảng viên" required maxLength={120} {...register('teamTitle')} /><label className="block text-sm font-medium">Giới thiệu chung về đội ngũ<textarea aria-label="Giới thiệu chung về đội ngũ" rows={7} maxLength={3000} className={textAreaClass} {...register('teamIntroduction')} /></label></div>
    </fieldset>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"><p className="text-xs text-slate-500">{isDirty ? 'Có thay đổi chưa lưu.' : 'Nội dung đã được lưu.'}</p><Button type="submit" loading={busy} disabled={disabled || !isDirty}>Lưu nội dung giới thiệu</Button></div>
  </form></Card>;
}

export default function ManageAbout() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null);
  const [teacherRequest, setTeacherRequest] = useState(0);
  const teacherResult = useTeacherOptions(teacherRequest, editor?.type === 'instructors');
  const [formError, setFormError] = useState('');
  const [selection, setSelection] = useState(null);
  const [imageError, setImageError] = useState('');
  const alive = useRef(true);
  const request = useRef({ value: 0 });
  const load = useCallback(async () => {
    const current = ++request.current.value;
    setLoading(true); setError('');
    try { const response = await aboutService.admin(); if (alive.current && request.current.value === current) setData(response.data); }
    catch (err) { if (alive.current && request.current.value === current) setError(message(err)); }
    finally { if (alive.current && request.current.value === current) setLoading(false); }
  }, []);
  useEffect(() => { const counter = request.current; alive.current = true; load(); return () => { alive.current = false; counter.value++; }; }, [load]);
  useEffect(() => () => { if (selection) URL.revokeObjectURL(selection.preview); }, [selection]);
  const open = (type, item) => {
    if (type === 'instructors') setTeacherRequest(value => value + 1);
    setFormError(''); setImageError(''); setSelection(null);
    setEditor({ type, values: item ? { ...item, teacherId: item.teacherId || '' } : type === 'photos' ? { caption: '', order: 0, isVisible: true } : { teacherId: '', specialty: '', biography: '', order: 0, isVisible: true } });
  };
  const close = () => { if (!busy) { setEditor(null); setSelection(null); setImageError(''); } };
  const field = (name, value) => setEditor(current => ({ ...current, values: { ...current.values, [name]: value } }));
  const selectImage = event => {
    const file = event.target.files?.[0]; if (!file) return;
    setImageError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      event.target.value = ''; setSelection(null); setImageError('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.'); return;
    }
    setSelection({ file, preview: URL.createObjectURL(file) });
  };
  const save = async event => {
    event.preventDefault(); if (imageError) return;
    if (editor.type === 'instructors' && (teacherResult.loading || teacherResult.error)) return;
    if (!selection && !editor.values.image) { setImageError('Vui lòng chọn ảnh trước khi lưu.'); return; }
    setBusy(true); setFormError(''); setNotice('');
    try {
      await aboutService.save(editor.type, editor.values._id, editor.values, selection?.file);
      setEditor(null); setSelection(null); setNotice('Đã lưu nội dung About us.'); await load();
    } catch (err) { setFormError(message(err)); }
    finally { setBusy(false); }
  };
  const toggle = async (type, item) => {
    setBusy(true); setError(''); setNotice('');
    try { await aboutService.save(type, item._id, { isVisible: !item.isVisible }); setNotice(item.isVisible ? 'Đã ẩn mục khỏi About us.' : 'Đã hiển thị mục trên About us.'); await load(); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  };
  const remove = async (type, item) => {
    if (!window.confirm(`Xóa ${type === 'photos' ? 'ảnh' : 'hồ sơ giảng viên'} "${item.caption || item.name}" khỏi About us?`)) return;
    setBusy(true); setError(''); setNotice('');
    try { await aboutService.remove(type, item._id); setNotice('Đã xóa nội dung giới thiệu.'); await load(); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  };
  const actions = (type, item) => <div className="flex flex-wrap gap-1.5">
    <Button size="sm" variant="secondary" icon={Pencil} disabled={busy} aria-label={`Sửa ${item.caption || item.name}`} onClick={() => open(type, item)}>Sửa</Button>
    <Button size="sm" variant="ghost" icon={item.isVisible ? EyeOff : Eye} disabled={busy} aria-label={`${item.isVisible ? 'Ẩn' : 'Hiện'} ${item.caption || item.name}`} onClick={() => toggle(type, item)}>{item.isVisible ? 'Ẩn' : 'Hiện'}</Button>
    <Button size="sm" variant="ghost" icon={Trash2} disabled={busy} className="text-red-600" aria-label={`Xóa ${item.caption || item.name}`} onClick={() => remove(type, item)}>Xóa</Button>
  </div>;

  return <div className="space-y-7">
    <PageHeader title="Quản lý About us" description="Chỉnh lời giới thiệu, ảnh trung tâm và hồ sơ giảng viên trên website." actions={<><Button icon={RefreshCw} variant="secondary" disabled={loading || busy} onClick={load}>Tải lại</Button><Link to="/about" target="_blank" rel="noreferrer" className="link-button link-button-secondary">Xem trang About us <ExternalLink size={15} /></Link></>} />
    {notice && <p role="status" className="p-4 rounded-lg bg-green-50 text-sm text-green-800">{notice}</p>}
    {error && <div role="alert" className="text-sm text-red-600 space-y-3"><p>{error}</p><Button variant="secondary" disabled={loading} onClick={load}>Tải lại nội dung</Button></div>}
    {!data ? loading && <div role="status" aria-label="Đang tải About us"><Skeleton className="h-80" /></div> : <>
      <SettingsForm settings={data.settings} disabled={busy || loading} onBusyChange={setBusy} onSaved={settings => { setData(current => ({ ...current, settings })); setNotice('Đã lưu phần giới thiệu trung tâm và đội ngũ.'); }} />
      <section aria-labelledby="manage-about-photos"><div className="flex flex-wrap items-end justify-between gap-4 mb-5"><div><h2 id="manage-about-photos" className="text-xl font-semibold">Hình ảnh trung tâm</h2><p className="text-xs text-slate-500 mt-2">Ảnh có thứ tự nhỏ nhất và đang hiển thị sẽ làm ảnh giới thiệu chính. Các ảnh còn lại nằm trong thư viện ảnh.</p></div><Button icon={Plus} disabled={busy} onClick={() => open('photos')}>Thêm ảnh trung tâm</Button></div>
        {!data.photos.length ? <Card className="p-8 text-center text-sm text-slate-500">Chưa có ảnh trung tâm. Thêm ảnh thực tế để giới thiệu không gian học tập.</Card> : <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">{data.photos.map(item => <Card key={item._id} className="overflow-hidden"><AboutImage src={item.image} alt={item.caption} className="aspect-video" /><div className="p-4 space-y-3"><div className="flex flex-wrap justify-between items-start gap-2"><h3 className="font-medium break-words min-w-0">{item.caption}</h3><Badge variant={item.isVisible ? 'success' : 'default'}>{item.isVisible ? 'Đang hiển thị' : 'Đã ẩn'}</Badge></div><p className="text-xs text-slate-500">Thứ tự: {item.order}</p>{actions('photos', item)}</div></Card>)}</div>}
      </section>
      <section aria-labelledby="manage-about-team" className="border-t border-border pt-7"><div className="flex flex-wrap items-end justify-between gap-4 mb-5"><div><h2 id="manage-about-team" className="text-xl font-semibold">Đội ngũ giảng viên</h2><p className="text-xs text-slate-500 mt-2">Ảnh chân dung, chuyên môn và vài dòng giới thiệu riêng cho từng người.</p></div><Button icon={Plus} disabled={busy} onClick={() => open('instructors')}>Thêm giảng viên giới thiệu</Button></div>
        {!data.instructors.length ? <Card className="p-8 text-center text-sm text-slate-500">Chưa có hồ sơ giảng viên trên About us.</Card> : <div className="grid xl:grid-cols-2 gap-4">{data.instructors.map(item => <Card key={item._id} className="p-4 flex flex-col sm:flex-row gap-4"><AboutImage src={item.image} alt={item.name} className="h-28 w-24 rounded-lg shrink-0" /><div className="min-w-0 flex-1 space-y-2"><div className="flex flex-wrap justify-between items-start gap-2"><h3 className="font-medium break-words">{item.name}</h3><Badge variant={item.isVisible ? 'success' : 'default'}>{item.isVisible ? 'Đang hiển thị' : 'Đã ẩn'}</Badge></div><p className="text-xs text-primary break-words">{item.specialty}</p>{item.teacherNeedsSelection && <p className="text-xs text-amber-700">Cần chọn lại giảng viên trong mục Sửa. Hồ sơ này chưa hiển thị công khai.</p>}<p className="text-sm text-slate-500 whitespace-pre-line line-clamp-3 break-words">{item.biography}</p><p className="text-xs text-slate-500">Thứ tự: {item.order}</p>{actions('instructors', item)}</div></Card>)}</div>}
      </section>
    </>}

    <Modal isOpen={!!editor} onClose={close} title={editor?.type === 'photos' ? editor.values._id ? 'Sửa ảnh trung tâm' : 'Thêm ảnh trung tâm' : editor?.values._id ? 'Sửa giảng viên giới thiệu' : 'Thêm giảng viên giới thiệu'} size="lg">
      {editor && <form onSubmit={save} className="space-y-5"><div className="grid md:grid-cols-[220px_minmax(0,1fr)] gap-6">
        <div className="min-w-0 space-y-3"><label htmlFor="about-image" className="block text-sm font-medium">{editor.type === 'photos' ? 'Ảnh trung tâm *' : 'Ảnh giảng viên *'}</label><AboutImage src={selection?.preview || editor.values.image} alt="Ảnh đang chọn" loading="eager" className={`${editor.type === 'photos' ? 'aspect-video' : 'aspect-[4/5] max-w-56'} rounded-lg border border-border`} emptyMessage="Chọn ảnh để xem trước" /><input id="about-image" name="aboutImage" type="file" aria-label="Ảnh About us" aria-describedby="about-image-help about-image-error" aria-invalid={!!imageError || undefined} accept="image/jpeg,image/png,image/webp" required={!editor.values.image} disabled={busy} onChange={selectImage} className="block w-full min-w-0 border border-border rounded-lg p-2 text-xs file:mr-2 file:border-0 file:rounded file:bg-primary-light file:text-primary file:px-2 file:py-2" /><p id="about-image-help" className="text-xs text-slate-500">JPG, PNG hoặc WebP, tối đa 5 MB. {editor.type === 'photos' ? 'Nên dùng ảnh ngang.' : 'Nên dùng ảnh chân dung tỉ lệ 4:5.'}{editor.values.image && ' Không chọn ảnh mới sẽ giữ ảnh hiện tại.'}</p><p id="about-image-error" role={imageError ? 'alert' : undefined} className="text-sm text-red-600">{imageError}</p></div>
        <fieldset disabled={busy} className="min-w-0 space-y-4">{editor.type === 'photos' ? <Input label="Chú thích ảnh *" aria-label="Chú thích ảnh" required maxLength={200} value={editor.values.caption} onChange={e => field('caption', e.target.value)} /> : <><TeacherSelect label="Giảng viên *" aria-label="Giảng viên giới thiệu" result={teacherResult} required value={editor.values.teacherId} onChange={e => field('teacherId', e.target.value)} disabled={busy} />{editor.values.teacherNeedsSelection && <p className="text-xs text-amber-700">Hồ sơ cũ chưa liên kết với giảng viên hợp lệ. Vui lòng chọn lại từ danh sách; ảnh và giới thiệu hiện tại vẫn được giữ.</p>}<Input label="Chuyên môn / vai trò" aria-label="Chuyên môn giảng viên" maxLength={160} value={editor.values.specialty} onChange={e => field('specialty', e.target.value)} placeholder="Ví dụ: Guitar Acoustic, Fingerstyle..." /><label className="block text-sm font-medium">Giới thiệu giảng viên *<textarea aria-label="Giới thiệu giảng viên" required maxLength={4000} rows={5} value={editor.values.biography} onChange={e => field('biography', e.target.value)} className={textAreaClass} /></label></>}
          <Input label="Thứ tự hiển thị" aria-label="Thứ tự hiển thị About us" type="number" required min={0} max={100000} step={1} value={editor.values.order} onChange={e => field('order', e.target.value)} /><p className="text-xs text-slate-500">Số nhỏ đứng trước; các mục cùng số giữ thứ tự tạo.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={editor.values.isVisible} onChange={e => field('isVisible', e.target.checked)} className="mt-1 accent-primary" />Hiển thị trên About us</label>
        </fieldset>
      </div>{formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}<div className="flex flex-wrap justify-end gap-2 pt-4 border-t border-border"><Button variant="secondary" disabled={busy} onClick={close}>Hủy</Button><Button type="submit" loading={busy} disabled={!!imageError || (editor.type === 'instructors' && (teacherResult.loading || !!teacherResult.error || !teacherResult.teachers.length))}>Lưu {editor.type === 'photos' ? 'ảnh trung tâm' : 'giảng viên giới thiệu'}</Button></div></form>}
    </Modal>
  </div>;
}
