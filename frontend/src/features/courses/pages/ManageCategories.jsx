import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { Button, Input, Modal, Table } from '../../../components/ui/index.jsx';
import { categoryService } from '../api/category.js';

const initialValues = { name: '', description: '', order: 0 };

export default function ManageCategories() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const { register, handleSubmit, reset, formState: { errors } } = useForm({ defaultValues: initialValues });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const { data } = await categoryService.getAll(); setCategories(data); }
    catch (err) { setError(err.response?.data?.message || 'Không thể tải danh mục.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const openForm = category => {
    setEditing(category); setFormError(''); setSuccess('');
    reset(category ? { name: category.name, description: category.description || '', order: category.order } : initialValues);
    setModalOpen(true);
  };
  const save = async data => {
    setSaving(true); setFormError(''); setSuccess('');
    try {
      if (editing) await categoryService.update(editing._id, data);
      else await categoryService.create(data);
      setModalOpen(false);
      setSuccess(editing ? 'Cập nhật danh mục thành công.' : 'Thêm danh mục thành công.');
      await load();
    } catch (err) {
      setFormError(err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Không thể lưu danh mục.');
    } finally { setSaving(false); }
  };
  const remove = async category => {
    if (!confirm(`Xóa danh mục "${category.name}"?`)) return;
    setDeleting(category._id); setError(''); setSuccess('');
    try {
      await categoryService.delete(category._id);
      setSuccess('Xóa danh mục thành công.'); await load();
    } catch (err) { setError(err.response?.data?.message || 'Không thể xóa danh mục.'); }
    finally { setDeleting(null); }
  };

  const columns = [
    { key: 'order', title: 'Thứ tự' },
    { key: 'name', title: 'Tên danh mục' },
    { key: 'slug', title: 'Slug' },
    { key: 'description', title: 'Mô tả', render: value => <p className="min-w-40 max-w-sm whitespace-pre-wrap break-words">{value || '—'}</p> },
    { key: '_id', title: 'Thao tác', render: (_, row) => <div className="flex gap-2">
      <Button size="sm" variant="secondary" icon={Pencil} disabled={!!deleting} onClick={() => openForm(row)}>Sửa</Button>
      <Button size="sm" variant="danger" icon={Trash2} loading={deleting === row._id} disabled={!!deleting} onClick={() => remove(row)}>Xóa</Button>
    </div> },
  ];

  return <div className="space-y-6">
    <PageHeader title={<>Quản lý danh mục khóa học</>} description={<>{categories.length} danh mục · Thứ tự nhỏ hơn hiển thị trước</>} actions={<><Button icon={Plus} onClick={() => openForm(null)}>Thêm danh mục</Button></>} />
    {success && <p role="status" className="rounded-xl bg-green-50 p-4 text-green-700">{success}</p>}
    {error && <div role="alert" className="rounded-xl bg-red-50 p-4 space-y-3">
      <p className="text-red-600">{error}</p><Button variant="secondary" size="sm" onClick={load}>Tải lại danh sách</Button>
    </div>}
    <Table columns={columns} data={categories} loading={loading} emptyMessage="Chưa có danh mục. Hãy thêm danh mục đầu tiên." />
    <Modal isOpen={modalOpen} onClose={() => !saving && setModalOpen(false)} title={editing ? 'Sửa danh mục' : 'Thêm danh mục'}>
      <form onSubmit={handleSubmit(save)} className="space-y-4">
        <Input label="Tên danh mục *" aria-label="Tên danh mục" maxLength={100} error={errors.name?.message}
          {...register('name', { required: 'Vui lòng nhập tên danh mục.', validate: value => value.trim().length >= 2 || 'Tên phải có ít nhất 2 ký tự.' })} />
        <label className="block text-sm font-medium text-gray-700">Mô tả
          <textarea rows={3} maxLength={2000} {...register('description')} className="mt-2 block w-full rounded-xl border border-gray-200 p-3 focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </label>
        <Input label="Thứ tự hiển thị" aria-label="Thứ tự hiển thị" type="number" step="1" error={errors.order?.message}
          {...register('order', { valueAsNumber: true, required: 'Vui lòng nhập thứ tự.', validate: value => Number.isSafeInteger(value) || 'Thứ tự phải là số nguyên.' })} />
        {formError && <p role="alert" className="text-sm text-red-600">{formError}</p>}
        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Hủy</Button>
          <Button type="submit" loading={saving}>{editing ? 'Lưu thay đổi' : 'Tạo danh mục'}</Button>
        </div>
      </form>
    </Modal>
  </div>;
}
