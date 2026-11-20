import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useState, useEffect } from 'react';
import { Table, Badge, Button, Modal, Input, Select } from '../../../components/ui/index.jsx';
import { materialService } from '../api/material.js';
import { courseService } from '../../courses/api/course.js';
import { useForm } from 'react-hook-form';
import { Plus, Trash2, FileText, Search } from 'lucide-react';
import { matchesSearch } from '../../../utils/search.js';
import MaterialActions from '../components/MaterialActions.jsx';


const categoryOptions = [
  { value: 'sheet_nhac', label: 'Sheet nhạc' },
  { value: 'file_nhac', label: 'File âm thanh' },
  { value: 'video_huong_dan', label: 'Video hướng dẫn' },
  { value: 'tai_lieu_ly_thuyet', label: 'Lý thuyết' },
  { value: 'backing_track', label: 'Backing track' },
  { value: 'khac', label: 'Khác' },
];

export default function ManageMaterials() {
  const [materials, setMaterials] = useState([]);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [loadError, setLoadError] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);


  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm();

  const loadData = async () => {
    setLoading(true); setLoadError('');
    try {
      const [matRes, courseRes] = await Promise.all([
        materialService.getAll(),
        courseService.getAll()
      ]);
      setMaterials(matRes.data.materials || matRes.data || []);
      setCourses(courseRes.data.courses || courseRes.data || []);
    } catch (err) {
      setLoadError(err.response?.data?.message || 'Không thể tải tài liệu. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const onSubmit = async (data) => {
    try {
      const formData = new FormData();
      formData.append('title', data.title);
      if (data.description) formData.append('description', data.description);
      formData.append('category', data.category);
      if (data.course) formData.append('course', data.course);

      // Append file
      if (data.file && data.file[0]) {
        formData.append('file', data.file[0]);
      } else {
        return alert("Vui lòng chọn file!");
      }

      await materialService.upload(formData);
      setIsModalOpen(false);
      reset();
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Lỗi khi upload tài liệu');
    }
  };

  const handleDelete = async (id, title) => {
    if (!confirm(`Xóa tài liệu "${title}"?`)) return;
    try {
      await materialService.delete(id);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Lỗi khi xóa tài liệu');
    }
  };

  const filteredMaterials = materials.filter(material => (!category || material.category === category) && matchesSearch([
    material.title, material.description, material.originalName, material.course?.title,
    material.uploadedBy?.name, ...(material.tags || []),
  ], search));

  const columns = [
    { key: 'title', title: 'Tên tài liệu', render: (val, row) => (
        <div>
          <p className="font-medium">{val}</p>
          <p className="text-xs text-gray-500">{row.originalName}</p>
        </div>
    )},
    { key: 'category', title: 'Phân loại', render: (val) => {
      const cat = categoryOptions.find(c => c.value === val);
      return <Badge variant="default">{cat ? cat.label : val}</Badge>;
    }},
    { key: 'course', title: 'Khóa học', render: (val) => val?.title || 'Chung' },
    { key: 'fileSize', title: 'Dung lượng', render: (val) => val ? `${(val/1024/1024).toFixed(2)} MB` : '--' },
    { key: 'uploadedBy', title: 'Người Upload', render: (val) => val?.name || '--' },
    {
      key: '_id', title: 'Thao tác',
      render: (_, row) => (
        <div className="flex gap-2">
          <MaterialActions material={row} compact />
          <button onClick={() => handleDelete(row._id, row.title)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader title={<>Kho tài liệu</>} description={<>Quản lý các sheet nhạc, file PDF, âm thanh</>} actions={<><Button onClick={() => setIsModalOpen(true)} className="flex items-center gap-2">
          <Plus className="w-4 h-4" />
          Upload Tài Liệu
        </Button></>} />

      <div className="border-b border-border pb-5 mb-5 flex gap-4">
        <div className="flex-1 flex gap-3 items-center text-slate-700">
           <FileText className="w-5 h-5 text-primary" />
           <div>
             <p className="font-medium text-base">{materials.length} tài liệu</p>
             <p className="text-sm opacity-80">Tổng số file hiện có trên hệ thống</p>
           </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 mb-5 grid gap-4 sm:grid-cols-[1fr_auto] lg:grid-cols-[minmax(0,1fr)_220px_auto] items-end">
        <Input label="Tìm kiếm tài liệu" aria-label="Tìm kiếm tài liệu" type="search" icon={Search} containerClassName="min-w-0 sm:col-span-2 lg:col-span-1" maxLength={200} placeholder="Tên tài liệu, tên file, mô tả, khóa học hoặc người tải lên..." value={search} onChange={e => setSearch(e.target.value)} />
        <Select label="Phân loại tài liệu" aria-label="Phân loại tài liệu" value={category} onChange={e => setCategory(e.target.value)} options={[{ value: '', label: 'Tất cả phân loại' }, ...categoryOptions]} />
        <Button variant="secondary" disabled={!search && !category} onClick={() => { setSearch(''); setCategory(''); }}>Xóa bộ lọc</Button>
      </div>
      {loadError ? <div role="alert" className="bg-red-50 text-red-700 rounded-xl p-4"><p>{loadError}</p><Button className="mt-3" variant="secondary" onClick={loadData}>Tải lại tài liệu</Button></div> : <>
        {!loading && <p role="status" className="text-sm text-slate-500 mb-3">Tìm thấy {filteredMaterials.length}/{materials.length} tài liệu</p>}
        <Table columns={columns} data={filteredMaterials} loading={loading} emptyMessage={search.trim() || category ? 'Không tìm thấy tài liệu phù hợp. Hãy thay đổi hoặc xóa bộ lọc.' : 'Chưa có tài liệu nào.'} />
      </>}

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Upload Tài Liệu Mới" maxWidth="md">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input
            label="Tên tài liệu"
            placeholder="VD: Sheet nhạc River Flows In You"
            {...register('title', { required: 'Vui lòng nhập tên tài liệu' })}
            error={errors.title?.message}
          />

          <Select
            label="Loại tài liệu"
            options={categoryOptions}
            {...register('category', { required: 'Vui lòng chọn loại' })}
            error={errors.category?.message}
          />

          <Select
            label="Thuộc khóa học (Tùy chọn)"
            options={[{ value: '', label: '-- Dùng chung tất cả --' }, ...courses.map(c => ({ value: c._id, label: c.title }))]}
            {...register('course')}
          />

          <div className="space-y-1">
             <label className="block text-sm font-medium text-gray-700">File đính kèm</label>
             <input type="file" {...register('file', { required: 'Vui lòng chọn file' })} className="w-full border p-2 rounded-lg text-sm" />
             {errors.file && <p className="text-sm text-red-500">{errors.file.message}</p>}
          </div>

          <div className="pt-4 flex flex-wrap justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>Hủy</Button>
            <Button type="submit" loading={isSubmitting}>Upload</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
