import { useState, useEffect } from 'react';
import { Table, Badge, Button, Modal, Input, Select } from '../../components/ui';
import { userService } from '../../services';
import { Plus, Pencil, Trash2 } from 'lucide-react';

const ROLE_OPTIONS = [
  { value: 'student', label: 'Học viên' },
  { value: 'teacher', label: 'Giảng viên' },
  { value: 'admin', label: 'Quản trị' },
];

const emptyCreateForm = {
  name: '',
  email: '',
  password: '',
  role: 'student',
  phoneNumber: '',
};

export default function ManageUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState(emptyCreateForm);
  const [createSubmitting, setCreateSubmitting] = useState(false);

  const [editRow, setEditRow] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    phoneNumber: '',
    role: 'student',
    password: '',
  });
  const [editSubmitting, setEditSubmitting] = useState(false);

  const load = () => {
    setLoading(true);
    userService
      .getAll()
      .then((res) => setUsers(res.data.users || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setCreateForm(emptyCreateForm);
    setShowCreate(true);
  };

  const submitCreate = async (e) => {
    e.preventDefault();
    if (!createForm.name.trim() || !createForm.email.trim() || !createForm.password) {
      alert('Vui lòng nhập tên, email và mật khẩu.');
      return;
    }
    setCreateSubmitting(true);
    try {
      await userService.create({
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        password: createForm.password,
        role: createForm.role,
        phoneNumber: createForm.phoneNumber.trim(),
      });
      setShowCreate(false);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Không tạo được người dùng.');
    } finally {
      setCreateSubmitting(false);
    }
  };

  const openEdit = (row) => {
    setEditRow(row);
    setEditForm({
      name: row.name || '',
      email: row.email || '',
      phoneNumber: row.phoneNumber || '',
      role: row.role || 'student',
      password: '',
    });
  };

  const submitEdit = async (e) => {
    e.preventDefault();
    if (!editRow) return;
    if (!editForm.name.trim() || !editForm.email.trim()) {
      alert('Vui lòng nhập tên và email.');
      return;
    }
    setEditSubmitting(true);
    try {
      const payload = {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        phoneNumber: editForm.phoneNumber.trim(),
        role: editForm.role,
      };
      if (editForm.password.trim()) {
        payload.password = editForm.password;
      }
      await userService.update(editRow._id, payload);
      setEditRow(null);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Không cập nhật được.');
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Xóa tài khoản "${name}"? Thao tác không hoàn tác.`)) return;
    try {
      await userService.delete(id);
      load();
    } catch (err) {
      alert(err.response?.data?.message || 'Lỗi khi xóa!');
    }
  };

  const roleMap = { admin: 'danger', teacher: 'primary', student: 'default' };

  const columns = [
    { key: 'name', title: 'Tên' },
    { key: 'email', title: 'Email' },
    { key: 'role', title: 'Vai trò', render: (val) => <Badge variant={roleMap[val]}>{val}</Badge> },
    { key: 'phoneNumber', title: 'SĐT', render: (val) => val || '—' },
    {
      key: 'createdAt',
      title: 'Ngày tạo',
      render: (val) => (val ? new Date(val).toLocaleDateString('vi-VN') : '—'),
    },
    {
      key: '_id',
      title: 'Thao tác',
      render: (_, row) => (
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="p-1.5 text-gray-400 hover:text-primary hover:bg-primary/5 rounded-lg transition-colors cursor-pointer"
            title="Sửa"
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleDelete(row._id, row.name)}
            className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
            title="Xóa"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quản lý người dùng</h1>
          <p className="text-gray-500 mt-1">{users.length} tài khoản</p>
        </div>
        <Button onClick={openCreate} className="shrink-0">
          <Plus className="w-4 h-4 mr-2" />
          Thêm người dùng
        </Button>
      </div>

      <Table columns={columns} data={users} loading={loading} />

      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Thêm người dùng" size="md">
        <form onSubmit={submitCreate} className="space-y-4">
          <Input
            label="Họ tên"
            value={createForm.name}
            onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
            required
          />
          <Input
            label="Email"
            type="email"
            value={createForm.email}
            onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
            required
          />
          <Input
            label="Mật khẩu"
            type="password"
            autoComplete="new-password"
            value={createForm.password}
            onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
            required
            minLength={6}
          />
          <Select
            label="Vai trò"
            value={createForm.role}
            onChange={(e) => setCreateForm((f) => ({ ...f, role: e.target.value }))}
            options={ROLE_OPTIONS}
          />
          <Input
            label="Số điện thoại"
            value={createForm.phoneNumber}
            onChange={(e) => setCreateForm((f) => ({ ...f, phoneNumber: e.target.value }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setShowCreate(false)}>
              Hủy
            </Button>
            <Button type="submit" loading={createSubmitting}>
              Tạo tài khoản
            </Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!editRow} onClose={() => setEditRow(null)} title="Sửa người dùng" size="md">
        <form onSubmit={submitEdit} className="space-y-4">
          <Input
            label="Họ tên"
            value={editForm.name}
            onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
            required
          />
          <Input
            label="Email"
            type="email"
            value={editForm.email}
            onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
            required
          />
          <Select
            label="Vai trò"
            value={editForm.role}
            onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
            options={ROLE_OPTIONS}
          />
          <Input
            label="Số điện thoại"
            value={editForm.phoneNumber}
            onChange={(e) => setEditForm((f) => ({ ...f, phoneNumber: e.target.value }))}
          />
          <Input
            label="Mật khẩu mới (để trống nếu giữ nguyên)"
            type="password"
            autoComplete="new-password"
            value={editForm.password}
            onChange={(e) => setEditForm((f) => ({ ...f, password: e.target.value }))}
            minLength={editForm.password ? 6 : undefined}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditRow(null)}>
              Hủy
            </Button>
            <Button type="submit" loading={editSubmitting}>
              Lưu thay đổi
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
