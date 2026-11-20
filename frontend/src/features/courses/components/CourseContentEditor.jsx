import { useState } from 'react';
import { Button, Input } from '../../../components/ui/index.jsx';
import { courseService } from '../api/course.js';

export default function CourseContentEditor({ course, onSaved }) {
  const [lessons, setLessons] = useState(course.lessons || []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const update = (index, field, value) => setLessons(items => items.map((item, i) => i === index ? { ...item, [field]: value } : item));
  const save = async e => {
    e.preventDefault(); setBusy(true); setError('');
    try { await courseService.update(course._id, { lessons }); onSaved(); }
    catch (err) { setError(err.response?.data?.message || 'Không thể lưu bài học.'); }
    finally { setBusy(false); }
  };
  return <form onSubmit={save} className="space-y-5">
    <p className="text-sm text-gray-500">Video và tài liệu chỉ hiển thị trong phòng học sau khi học viên thanh toán và kích hoạt mã.</p>
    <p className="text-sm text-blue-700 bg-blue-50 rounded-xl p-3">Để học viên vừa xem trực tiếp vừa tải về, hãy tải file lên Kho tài liệu và chọn khóa học này. File sẽ xuất hiện trong mục Tài liệu khóa học khi học viên vào học. Các link bên dưới dùng để mở nguồn tài liệu bên ngoài.</p>
    {lessons.map((lesson, index) => <div key={index} className="border rounded-xl p-4 space-y-3">
      <Input label={`Bài ${index + 1}: tiêu đề`} required value={lesson.title} onChange={e => update(index, 'title', e.target.value)} />
      <Input label="Link video (HTTPS)" type="url" value={lesson.videoUrl || ''} onChange={e => update(index, 'videoUrl', e.target.value)} placeholder="https://..." />
      {(lesson.resources || []).map((r, ri) => <div key={ri} className="flex flex-wrap items-end gap-2">
        <Input label="Tên tài liệu" value={r.title || ''} onChange={e => update(index, 'resources', lesson.resources.map((v, i) => i === ri ? { ...v, title: e.target.value } : v))} />
        <Input label="Link tài liệu (HTTPS)" type="url" required value={r.url} onChange={e => update(index, 'resources', lesson.resources.map((v, i) => i === ri ? { ...v, url: e.target.value } : v))} />
        <Button type="button" variant="ghost" onClick={() => update(index, 'resources', lesson.resources.filter((_, i) => i !== ri))}>Xóa</Button>
      </div>)}
      <div className="flex gap-2"><Button type="button" variant="outline" onClick={() => update(index, 'resources', [...(lesson.resources || []), { title: '', url: '' }])}>Thêm tài liệu</Button><Button type="button" variant="danger" onClick={() => setLessons(items => items.filter((_, i) => i !== index))}>Xóa bài</Button></div>
    </div>)}
    {error && <p role="alert" className="text-red-600">{error}</p>}
    <div className="flex gap-3"><Button type="button" variant="outline" onClick={() => setLessons(items => [...items, { title: '', videoUrl: '', resources: [] }])}>Thêm bài học</Button><Button type="submit" loading={busy}>Lưu nội dung</Button></div>
  </form>;
}
