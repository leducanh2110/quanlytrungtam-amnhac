import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useState, useEffect, useCallback } from 'react';
import { Button, Modal, Input, Select } from '../../../components/ui/index.jsx';
import { userService } from '../api/user.js';
import { Plus, Pencil, Trash2, User, Mail, Lock, Phone, Shield, Search, BookOpen, GraduationCap } from 'lucide-react';
import useRemoteData from '../../../hooks/useRemoteData.js';

const ROLE_OPTIONS = [
  { value: 'guest', label: 'Khách' },
  { value: 'student', label: 'Học viên' },
  { value: 'teacher', label: 'Giảng viên' },
  { value: 'admin', label: 'Admin' },
];

const emptyCreateForm = {
  name: '',
  email: '',
  password: '',
  role: 'guest',
  phoneNumber: '',
};

const studyFormats = { online_self_paced: 'Tự học video', online_group: 'Lớp online', online_1v1: 'Online 1–1', offline_class: 'Lớp offline', offline_1v1: 'Offline 1–1', online: 'Online' };
const classStatuses = { active: 'Đang học', upcoming: 'Sắp bắt đầu', finished: 'Đã kết thúc' };
const registrationStatus = item => item.status === 'pending' ? 'Chờ duyệt / thanh toán'
  : item.enrollmentType === 'online_self_paced' ? item.activated ? 'Đã kích hoạt' : 'Chờ kích hoạt'
    : item.enrollmentType?.startsWith('online') && !item.activated ? 'Chờ mở quyền học' : 'Đã duyệt';

function StudentLearning({ learning = { courses: [], classes: [] } }) {
  const courses = learning.courses || [], classes = learning.classes || [];
  return <div className="space-y-3 border-t border-slate-100 pt-3" data-student-learning>
    <div className="space-y-2">
      <h4 className="text-xs font-semibold text-slate-600 flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5" />Khóa học ({courses.length})</h4>
      {!courses.length ? <p className="text-xs text-slate-400">Chưa có thông tin khóa học.</p> : <ul className="space-y-2">{courses.map((course, index) => <li key={course._id || index} className="border-l-2 border-primary/25 pl-3 py-1 min-w-0">
        <p className="text-sm font-medium text-slate-800 break-words">{course.title}</p>
        <div className="flex flex-wrap gap-1 mt-1.5">{[...new Map((course.registrations || []).map(item => [`${item.enrollmentType}:${item.status}:${item.activated}`, item])).values()].map(item => <span key={item._id} className={`inline-block rounded px-1.5 py-0.5 text-[10px] leading-relaxed ${item.status === 'pending' || (item.enrollmentType === 'online_self_paced' && !item.activated) ? 'bg-amber-100 text-amber-900' : 'text-slate-600'}`}>{studyFormats[item.enrollmentType] || 'Đăng ký khóa học'} · {registrationStatus(item)}</span>)}
          {!course.registrations?.length && course.throughClass && <span className="text-[11px] text-blue-700">Tham gia qua lớp học</span>}
        </div>
        {(course.registrations || []).filter(item => item.class && !classes.some(cls => cls._id === item.class._id)).map(item => <p key={item._id} className="mt-1 text-xs text-slate-500 break-words">Lớp đăng ký: {item.class.name} · Chưa vào danh sách lớp</p>)}
      </li>)}</ul>}
    </div>
    <div className="space-y-2">
      <h4 className="text-xs font-semibold text-slate-600 flex items-center gap-1.5"><GraduationCap className="w-3.5 h-3.5" />Lớp tham gia ({classes.length})</h4>
      {!classes.length ? <p className="text-xs text-slate-400">Chưa tham gia lớp học nào.</p> : <ul className="space-y-2">{classes.map(cls => <li key={cls._id} className="border-l-2 border-slate-200 pl-3 py-1 min-w-0"><p className="text-sm font-medium text-slate-800 break-words">{cls.name}</p><p className="text-xs text-slate-500 mt-1 break-words">{cls.course?.title}</p><p className="text-[11px] text-slate-500 mt-1">{cls.mode === 'online' ? 'Online' : 'Offline'}{cls.oneToOne ? ' 1–1' : ' theo lớp'} · {classStatuses[cls.status] || 'Đang cập nhật'}</p></li>)}</ul>}
    </div>
  </div>;
}

export default function ManageUsers() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [revision, setRevision] = useState(0);
  const load = () => setRevision(value => value + 1);
  const fetchUsers = useCallback(config => userService.getAll(query ? { search: query } : {}, config), [query]);
  const result = useRemoteData(JSON.stringify([query, revision]), fetchUsers);
  const { loading, error } = result;
  const users = result.data?.users || [];
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState(emptyCreateForm);
  const [createSubmitting, setCreateSubmitting] = useState(false);

  const [editRow, setEditRow] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    phoneNumber: '',
    role: 'guest',
    password: '',
  });
  const [editSubmitting, setEditSubmitting] = useState(false);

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
      role: row.role || 'guest',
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

  const renderUser = row => <article key={row._id} className="rounded-lg border border-border bg-white p-4 space-y-3">
    <div className="flex items-start gap-3"><span className="w-9 h-9 shrink-0 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center font-semibold">{row.name?.charAt(0)?.toUpperCase()}</span><div className="min-w-0"><h3 className="font-semibold break-words">{row.name}</h3><p className="text-sm text-slate-500 break-all">{row.email}</p></div></div>
    <p className="text-sm text-slate-500">{row.phoneNumber || 'Chưa có số điện thoại'}</p>
    {(row.group === 'students' || (row.group === 'guests' && row.learning?.courses?.length > 0)) && <StudentLearning learning={row.learning} />}
    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-slate-400">{row.createdAt ? new Date(row.createdAt).toLocaleDateString('vi-VN') : ''}</span><div className="flex gap-1">
      <Button size="sm" variant="ghost" aria-label={`Sửa người dùng ${row.name}`} icon={Pencil} onClick={() => openEdit(row)}>Sửa</Button>
      <Button size="sm" variant="ghost" className="text-red-600" aria-label={`Xóa người dùng ${row.name}`} icon={Trash2} onClick={() => handleDelete(row._id, row.name)}>Xóa</Button>
    </div></div>
  </article>;

  return (
    <div className="space-y-6">
      <PageHeader title={<>Quản lý người dùng</>} description={<>Bốn vai trò riêng: Khách, Học viên, Giảng viên và Admin.</>} actions={<><Button onClick={openCreate} className="shrink-0 group">
          <Plus className="w-5 h-5 mr-2 " />
          Thêm người dùng
        </Button></>} />

      <div className="bg-white rounded-lg border border-slate-200 p-4 sm:p-5">
        <Input label="Tìm kiếm người dùng" aria-label="Tìm kiếm người dùng" type="search" icon={Search} maxLength={100} placeholder="Tên, email hoặc số điện thoại..." value={search} onChange={e => setSearch(e.target.value)} />
        <p className="text-xs text-slate-500 mt-3">Khách chỉ trở thành Học viên khi thanh toán khóa học hoặc học phí thành công. Đăng ký chờ thanh toán và mua riêng tab/bản nhạc vẫn là Khách. Khách chat chưa có tài khoản được quản lý trong Tin nhắn.</p>
      </div>
      {error && <div role="alert" className="bg-red-50 text-red-700 p-4 rounded-xl"><p>{error}</p><Button variant="secondary" className="mt-3" onClick={load}>Thử lại</Button></div>}
      {loading ? <p role="status" className="p-6 text-slate-500">Đang tải người dùng...</p> : !error && <>
        <p role="status" className="text-sm text-slate-500">{users.length} tài khoản{query ? ' phù hợp với tìm kiếm' : ''}</p>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
          {[['students', 'Học viên'], ['teachers', 'Giảng viên'], ['guests', 'Khách']].map(([group, label]) => {
            const members = users.filter(row => row.group === group);
            return <section key={group} aria-label={`Danh sách ${label}`} className="min-w-0 border-t-2 border-border pt-4">
              <div className="flex items-center justify-between mb-4"><h2 className="font-semibold text-base">{label}</h2><span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{members.length}</span></div>
              <div className="space-y-3">{members.length ? members.map(renderUser) : <p className="text-sm text-slate-500 py-8 text-center">{query ? 'Không tìm thấy người dùng phù hợp.' : 'Chưa có người dùng trong nhóm này.'}</p>}</div>
            </section>;
          })}
        </div>
        {users.some(row => row.role === 'admin') && <details className="bg-white border border-slate-200 rounded-lg p-4"><summary className="cursor-pointer font-semibold">Tài khoản quản trị ({users.filter(row => row.role === 'admin').length})</summary><div className="grid xl:grid-cols-3 gap-4 mt-4">{users.filter(row => row.role === 'admin').map(renderUser)}</div></details>}
      </>}

      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Thêm người dùng" size="md">
        <form onSubmit={submitCreate} className="space-y-4">
          <Input
            label="Họ tên"
            icon={User}
            value={createForm.name}
            onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
            required
            placeholder="Ví dụ: Nguyễn Văn A"
          />
          <Input
            label="Email"
            type="email"
            icon={Mail}
            value={createForm.email}
            onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
            required
            placeholder="email@example.com"
          />
          <Input
            label="Mật khẩu"
            type="password"
            icon={Lock}
            autoComplete="new-password"
            value={createForm.password}
            onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
            required
            minLength={6}
            placeholder="Ít nhất 6 ký tự"
          />
          <Select
            label="Vai trò"
            icon={Shield}
            value={createForm.role}
            onChange={(e) => setCreateForm((f) => ({ ...f, role: e.target.value }))}
            options={ROLE_OPTIONS.filter(option => option.value !== 'student')}
          />
          <Input
            label="Số điện thoại"
            icon={Phone}
            value={createForm.phoneNumber}
            onChange={(e) => setCreateForm((f) => ({ ...f, phoneNumber: e.target.value }))}
            placeholder="Nhập số điện thoại..."
          />
          <div className="flex flex-wrap justify-end gap-2 pt-2">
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
            icon={User}
            value={editForm.name}
            onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
            required
          />
          <Input
            label="Email"
            type="email"
            icon={Mail}
            value={editForm.email}
            onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
            required
          />
          <Select
            label="Vai trò"
            icon={Shield}
            value={editForm.role}
            onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
            options={ROLE_OPTIONS}
          />
          <p className="text-xs text-slate-500">Vai trò Khách và Học viên do hệ thống xác định theo thanh toán khóa học hoặc học phí đã xác nhận.</p>
          <Input
            label="Số điện thoại"
            icon={Phone}
            value={editForm.phoneNumber}
            onChange={(e) => setEditForm((f) => ({ ...f, phoneNumber: e.target.value }))}
          />
          <Input
            label="Mật khẩu mới"
            placeholder="Để trống nếu giữ nguyên"
            icon={Lock}
            type="password"
            autoComplete="new-password"
            value={editForm.password}
            onChange={(e) => setEditForm((f) => ({ ...f, password: e.target.value }))}
            minLength={editForm.password ? 6 : undefined}
          />
          <div className="flex flex-wrap justify-end gap-2 pt-2">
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
