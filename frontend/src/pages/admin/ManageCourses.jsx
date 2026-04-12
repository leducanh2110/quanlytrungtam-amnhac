import { useState, useEffect } from 'react';
import { Table, Button, Modal, Input, Card } from '../../components/ui';
import { courseService } from '../../services';
import { useForm } from 'react-hook-form';
import { Plus, Pencil, Trash2 } from 'lucide-react';

export default function ManageCourses() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const { register, handleSubmit, reset, setValue, formState: { errors } } = useForm();

  const load = () => { setLoading(true); courseService.getAll().then((res) => setCourses(res.data)).catch(() => {}).finally(() => setLoading(false)); };
  useEffect(() => { load(); }, []);

  const openCreate = () => { setEditing(null); reset({ title: '', description: '', price: '', duration: '', teacherName: '' }); setModalOpen(true); };
  const openEdit = (c) => { setEditing(c); reset({ title: c.title, description: c.description, price: c.price, duration: c.duration, teacherName: c.teacherName }); setModalOpen(true); };

  const onSubmit = async (data) => {
    setSaving(true);
    try {
      if (editing) { await courseService.update(editing._id, data); }
      else { await courseService.create(data); }
      setModalOpen(false); load();
    } catch (err) { alert(err.response?.data?.message || 'Lỗi!'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id, title) => {
    if (!confirm(`Xóa khóa học "${title}"?`)) return;
    try { await courseService.delete(id); load(); } catch (err) { alert(err.response?.data?.message || 'Lỗi!'); }
  };

  const columns = [
    { key: 'title', title: 'Tên khóa học' },
    { key: 'price', title: 'Giá', render: (val) => val ? `${val.toLocaleString()}đ` : '—' },
    { key: 'duration', title: 'Thời lượng', render: (val) => val || '—' },
    { key: 'teacherName', title: 'Giảng viên', render: (val) => val || '—' },
    {
      key: '_id', title: '',
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={() => openEdit(row)} className="p-1.5 text-gray-400 hover:text-primary hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"><Pencil className="w-4 h-4" /></button>
          <button onClick={() => handleDelete(row._id, row.title)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"><Trash2 className="w-4 h-4" /></button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quản lý Khóa học</h1>
          <p className="text-gray-500 mt-1">{courses.length} khóa học</p>
        </div>
        <Button onClick={openCreate}><Plus className="w-4 h-4" /> Thêm khóa học</Button>
      </div>

      <Table columns={columns} data={courses} loading={loading} />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Sửa khóa học' : 'Thêm khóa học mới'}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input label="Tên khóa học *" error={errors.title?.message} {...register('title', { required: 'Bắt buộc' })} />
          <Input label="Mô tả" {...register('description')} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Giá (VNĐ)" type="number" {...register('price')} />
            <Input label="Thời lượng" placeholder="3 tháng" {...register('duration')} />
          </div>
          <Input label="Giảng viên" {...register('teacherName')} />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>Hủy</Button>
            <Button type="submit" loading={saving}>{editing ? 'Lưu' : 'Tạo'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
