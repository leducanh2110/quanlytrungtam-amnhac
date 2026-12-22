import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useState, useEffect, useCallback } from 'react';
import { Table, Button, Modal, Input, Select, Badge } from '../../../components/ui/index.jsx';
import { courseService } from '../api/course.js';
import { categoryService } from '../api/category.js';
import { onlineService } from '../../enrollments/api/online.js';
import CourseContentEditor from '../components/CourseContentEditor.jsx';
import CourseImage from '../components/CourseImage.jsx';
import useRemoteData from '../../../hooks/useRemoteData.js';
import Pagination from '../../../components/Pagination.jsx';
import useTeacherOptions from '../../users/hooks/useTeacherOptions.js';
import TeacherSelect from '../../users/components/TeacherSelect.jsx';
import { Controller, useForm } from 'react-hook-form';
import { Plus, Pencil, Trash2, Search } from 'lucide-react';
import { Link } from 'react-router-dom';

const loadCategories = config => categoryService.getAll(config);

export default function ManageCourses() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [teacherRequest, setTeacherRequest] = useState(0);
  const teacherResult = useTeacherOptions(teacherRequest, modalOpen);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [contentCourse, setContentCourse] = useState(null);
  const [imageSelection, setImageSelection] = useState(null);
  const [imageError, setImageError] = useState('');
  useEffect(() => () => { if (imageSelection) URL.revokeObjectURL(imageSelection.preview); }, [imageSelection]);
  const selectImage = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImageError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      event.target.value = ''; setImageSelection(null);
      setImageError('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.'); return;
    }
    setImageSelection({ file, preview: URL.createObjectURL(file) });
  };
  const closeForm = () => {
    if (saving) return;
    setModalOpen(false); setImageSelection(null); setImageError('');
  };
  const editContent = async course => {
    try { const { data } = await onlineService.adminContent(course._id); setContentCourse(data); }
    catch (err) { alert(err.response?.data?.message || 'Không thể tải nội dung.'); }
  };
  const { register, handleSubmit, reset, control, formState: { errors } } = useForm();

  const load = () => { setError(''); setRevision(value => value + 1); };
  const fetchCourses = useCallback(async config => {
    const response = await courseService.getAllForAdmin({ page, limit: 20, ...(query ? { search: query } : {}), ...(category ? { category } : {}) }, config);
    const lastPage = Math.max(1, response.data.totalPages ?? 1);
    if (!config.signal.aborted && page > lastPage) setPage(current => current === page ? lastPage : current);
    return response;
  }, [query, category, page]);
  const courseResult = useRemoteData(JSON.stringify([query, category, page, revision]), fetchCourses);
  const categoryResult = useRemoteData(String(revision), loadCategories);
  const courses = courseResult.data?.courses || (Array.isArray(courseResult.data) ? courseResult.data : []);
  const total = courseResult.data?.total ?? courses.length, totalPages = courseResult.data?.totalPages ?? 1;
  const categories = categoryResult.data || [];
  const loading = courseResult.loading;
  const categoryError = categoryResult.error;
  const loadError = error || courseResult.error;
  useEffect(() => {
    const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const openCreate = () => { setTeacherRequest(value => value + 1); setEditing(null); setImageSelection(null); setImageError(''); setFormError(''); setSuccess(''); reset({ title: '', description: '', price: 0, teacherId: '', category: '', published: true }); setModalOpen(true); };
  const openEdit = (c) => { setTeacherRequest(value => value + 1); setEditing(c); setImageSelection(null); setImageError(''); setFormError(''); setSuccess(''); reset({ title: c.title, description: c.description, price: c.price, teacherId: c.teacherId || '', category: c.category?._id || c.category || '', published: (c.onlineFormats || ['self_paced']).includes('self_paced') }); setModalOpen(true); };

  const onSubmit = async (data) => {
    if (teacherResult.loading || teacherResult.error) return;
    if (imageError) return;
    if (!imageSelection && !editing?.image) { setImageError('Vui lòng thêm ảnh đại diện cho khóa học.'); return; }
    setSaving(true); setFormError(''); setSuccess('');
    try {
      const { published, ...fields } = data;
      const payload = { ...fields, category: data.category || null, onlineFormats: published ? ['self_paced'] : [] };
      if (editing) { await courseService.update(editing._id, payload, imageSelection?.file); }
      else { await courseService.create(payload, imageSelection.file); }
      setModalOpen(false); setImageSelection(null); setSuccess(editing ? 'Cập nhật khóa học thành công.' : 'Thêm khóa học thành công.'); await load();
    } catch (err) { setFormError(err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Không thể lưu khóa học.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id, title) => {
    if (!confirm(`Xóa khóa học "${title}"?`)) return;
    setDeleting(id); setError(''); setSuccess('');
    try { await courseService.delete(id); setSuccess('Xóa khóa học thành công.'); await load(); }
    catch (err) { setError(err.response?.data?.message || 'Không thể xóa khóa học.'); }
    finally { setDeleting(null); }
  };

  const columns = [
    { key: 'title', title: 'Tên khóa học', render: (title, row) => <div className="flex items-center gap-3 min-w-52"><CourseImage src={row.image} title={title} compact className="h-12 w-20 shrink-0 rounded-md border border-border" /><span className="font-medium">{title}</span></div> },
    { key: 'category', title: 'Danh mục', render: value => value?.name ? <Badge variant="primary">{value.name}</Badge> : 'Chưa phân loại' },
    { key: 'price', title: 'Giá', render: (val) => val ? `${val.toLocaleString('vi-VN')}đ` : 'Miễn phí' },
    { key: 'teacherName', title: 'Giảng viên', render: (val) => val || 'Chưa phân công' },
    {
      key: '_id', title: '',
      render: (_, row) => (
        <div className="flex gap-1">
          {row.onlineFormats?.includes('self_paced') ? <Link className="text-sm text-blue-600 px-2 self-center" to={`/admin/lectures?course=${row._id}`}>Bài giảng</Link> : <button onClick={() => editContent(row)} className="text-sm text-blue-600 px-2">Video & tài liệu</button>}
          <button aria-label={`Sửa khóa học ${row.title}`} onClick={() => openEdit(row)} className="p-1.5 text-gray-400 hover:text-primary hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"><Pencil className="w-4 h-4" /></button>
          <button disabled={!!deleting} aria-label={`Xóa khóa học ${row.title}`} onClick={() => handleDelete(row._id, row.title)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"><Trash2 className="w-4 h-4" /></button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader title={<>Quản lý Khóa học</>} description={<>Quản lý nội dung và giá khóa học tự học.</>} actions={<><Button onClick={openCreate}><Plus className="w-4 h-4" /> Thêm khóa học</Button></>} />

      <div className="grid md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_220px_auto] items-end gap-4 bg-white border border-slate-200 rounded-lg p-4 sm:p-5 mb-5">
        <Input label="Tìm kiếm khóa học" aria-label="Tìm kiếm khóa học" type="search" icon={Search} maxLength={200} placeholder="Tên hoặc nội dung khóa học..." value={search} onChange={e => setSearch(e.target.value)} />
        <Select label="Lọc theo danh mục" aria-label="Lọc theo danh mục" value={category} disabled={categoryResult.loading || !!categoryError} onChange={e => { setCategory(e.target.value); setPage(1); }} options={[{ value: '', label: 'Tất cả danh mục' }, ...categories.map(item => ({ value: item._id, label: item.name }))]} />
        <Button variant="secondary" disabled={!search && !category} onClick={() => { setSearch(''); setQuery(''); setCategory(''); setPage(1); }}>Xóa bộ lọc</Button>
      </div>

      {success && <p role="status" className="mb-4 rounded-xl bg-green-50 p-4 text-green-700">{success}</p>}
      {(loadError || categoryError) && <div role="alert" className="mb-4 rounded-xl bg-red-50 p-4 space-y-2">
        {loadError && <p className="text-red-600">{loadError}</p>}
        {categoryError && <p className="text-red-600">{categoryError}</p>}
        <Button variant="secondary" size="sm" onClick={load}>Tải lại</Button>
      </div>}
      {!loadError && <><p role="status" className="mb-3 text-sm text-slate-500">{loading ? 'Đang tìm khóa học...' : `Tìm thấy ${total} khóa học`}</p><Table columns={columns} data={courses} loading={loading} emptyMessage="Không tìm thấy khóa học phù hợp. Hãy thay đổi hoặc xóa bộ lọc." /><Pagination page={page} totalPages={totalPages} total={total} loading={loading} onChange={setPage} label="khóa học" /></>}

      <Modal isOpen={modalOpen} onClose={closeForm} title={editing ? 'Sửa khóa học' : 'Thêm khóa học mới'}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input label="Tên khóa học *" error={errors.title?.message} {...register('title', { required: 'Bắt buộc' })} />
          <div className="space-y-2">
            <label htmlFor="course-image" className="block text-sm font-medium text-slate-700">Ảnh đại diện khóa học *</label>
            <CourseImage src={imageSelection?.preview || editing?.image} title={editing?.title || 'mới'} className="aspect-video rounded-lg border border-border" loading="eager" />
            <input id="course-image" name="courseImage" aria-label="Ảnh đại diện khóa học" aria-invalid={!!imageError || undefined} aria-describedby="course-image-help course-image-error" type="file" accept="image/jpeg,image/png,image/webp" required={!editing?.image} disabled={saving} onChange={selectImage} className="block w-full rounded-lg border border-border bg-white p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary-light file:px-3 file:py-2 file:text-primary cursor-pointer" />
            <p id="course-image-help" className="text-xs text-slate-500">JPG, PNG hoặc WebP, tối đa 5 MB. Nên dùng ảnh ngang tỉ lệ 16:9.{editing?.image ? ' Không chọn ảnh mới sẽ giữ ảnh hiện tại.' : editing ? ' Khóa học này chưa có ảnh, vui lòng bổ sung.' : ''}</p>
            <p id="course-image-error" role={imageError ? 'alert' : undefined} className="text-sm text-red-600">{imageError}</p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="course-description" className="block text-sm font-medium text-gray-700">Mô tả</label>
            <textarea id="course-description" rows={5} maxLength={2000} className="motion-field w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-white text-sm hover:border-gray-300 focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none resize-y" {...register('description')} />
          </div>
          <Select label="Danh mục" aria-label="Danh mục khóa học" disabled={categoryResult.loading || !!categoryError} {...register('category')}
            options={[{ value: '', label: 'Chưa phân loại' }, ...categories.map(category => ({ value: category._id, label: category.name }))]} />
          {categoryError && <p role="alert" className="text-sm text-red-600">{categoryError} Hãy đóng form và tải lại danh sách.</p>}
          <Input label="Giá (VNĐ)" type="number" min="0" step="1" error={errors.price?.message} {...register('price', { valueAsNumber: true, required: 'Bắt buộc', min: { value: 0, message: 'Giá không được âm.' }, validate: value => Number.isSafeInteger(value) || 'Giá phải là số nguyên.' })} />
          <Controller name="teacherId" control={control} render={({ field }) => <TeacherSelect result={teacherResult} {...field} disabled={saving} />} />
          {editing?.teacherNeedsSelection && <p className="text-xs text-amber-700">Khóa học chưa liên kết với tài khoản giảng viên hợp lệ. Vui lòng chọn lại từ danh sách hoặc để Chưa phân công.</p>}
          <fieldset className="space-y-2"><legend className="text-sm font-medium mb-2">Hình thức online hỗ trợ</legend>
            <label className="flex gap-2 text-sm"><input type="checkbox" {...register('published')} /> Mở bán khóa học tự học</label>
          </fieldset>
          {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" disabled={saving} onClick={closeForm}>Hủy</Button>
            <Button type="submit" loading={saving} disabled={loading || !!categoryError || !!imageError || teacherResult.loading || !!teacherResult.error}>{editing ? 'Lưu' : 'Tạo'}</Button>
          </div>
        </form>
      </Modal>
      <Modal isOpen={!!contentCourse} onClose={() => setContentCourse(null)} title={`Nội dung: ${contentCourse?.title || ''}`} size="lg">
        {contentCourse && <CourseContentEditor key={contentCourse._id} course={contentCourse} onSaved={() => setContentCourse(null)} />}
      </Modal>
    </div>
  );
}
