import { useState, useEffect } from 'react';
import { Table, Badge, Button, Modal, Input, Select } from '../../components/ui';
import { materialService, courseService } from '../../services';
import { useForm } from 'react-hook-form';
import { Plus, Trash2, Download, FileText } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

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
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { user } = useAuth();
  
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm();

  const loadData = async () => {
    setLoading(true);
    try {
      const [matRes, courseRes] = await Promise.all([
        materialService.getAll(),
        courseService.getAll()
      ]);
      setMaterials(matRes.data.materials || matRes.data || []);
      setCourses(courseRes.data.courses || courseRes.data || []);
    } catch (err) {
      console.error(err);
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

  const handleDownload = (fileUrl) => {
    window.open(`http://localhost:5000${fileUrl}`, '_blank');
  };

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
          <button onClick={() => handleDownload(row.fileUrl)} className="p-1.5 text-gray-500 hover:text-primary hover:bg-blue-50 rounded-lg transition-colors cursor-pointer" title="Kho Modal">
            <Download className="w-4 h-4" />
          </button>
          <button onClick={() => handleDelete(row._id, row.title)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Kho tài liệu</h1>
          <p className="text-gray-500 mt-1">Quản lý các sheet nhạc, file PDF, âm thanh</p>
        </div>
        <Button onClick={() => setIsModalOpen(true)} className="flex items-center gap-2">
          <Plus className="w-4 h-4" />
          Upload Tài Liệu
        </Button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 mb-6 flex gap-4">
        <div className="flex-1 flex gap-4 items-center bg-blue-50 p-4 rounded-lg text-blue-800">
           <FileText className="w-8 h-8 text-primary" />
           <div>
             <p className="font-semibold text-lg">{materials.length} tài liệu</p>
             <p className="text-sm opacity-80">Tổng số file hiện có trên hệ thống</p>
           </div>
        </div>
      </div>

      <Table columns={columns} data={materials} loading={loading} />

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

          <div className="pt-4 flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>Hủy</Button>
            <Button type="submit" loading={isSubmitting}>Upload</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
