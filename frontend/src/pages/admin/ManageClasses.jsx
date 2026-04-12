import { useState, useEffect } from 'react';
import { Table, Button, Badge, Modal, Input, Select, Card } from '../../components/ui';
import { classService, courseService, userService } from '../../services';
import { useForm } from 'react-hook-form';
import { Plus, Pencil, Trash2, Users, UserPlus, UserMinus } from 'lucide-react';

export default function ManageClasses() {
  const [classes, setClasses] = useState([]);
  const [courses, setCourses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [allStudents, setAllStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const { register, handleSubmit, reset, formState: { errors } } = useForm();

  // Student Management
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [selectedClass, setSelectedClass] = useState(null);
  const [addStudentId, setAddStudentId] = useState('');
  const [studentLoading, setStudentLoading] = useState(false);

  const load = () => {
    setLoading(true);
    Promise.all([classService.getAll(), courseService.getAll(), userService.getAll()])
      .then(([clsRes, courseRes, userRes]) => {
        setClasses(clsRes.data.classes || []);
        setCourses(courseRes.data || []);
        const users = userRes.data.users || userRes.data || [];
        setTeachers(users.filter((u) => u.role === 'teacher'));
        setAllStudents(users.filter((u) => u.role === 'student'));
      }).catch(() => {}).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const openCreate = () => {
    setEditing(null);
    reset({ name: '', course: '', teacher: '', maxStudents: 10, status: 'upcoming' });
    setModalOpen(true);
  };

  const openEdit = (cls) => {
    setEditing(cls);
    reset({
      name: cls.name,
      course: cls.course?._id || cls.course || '',
      teacher: cls.teacher?._id || cls.teacher || '',
      maxStudents: cls.maxStudents,
      status: cls.status || 'upcoming',
    });
    setModalOpen(true);
  };

  const onSubmit = async (data) => {
    setSaving(true);
    try {
      if (editing) await classService.update(editing._id, data);
      else await classService.create(data);
      setModalOpen(false); load();
    } catch (err) { alert(err.response?.data?.message || 'Lỗi!'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Xóa lớp "${name}"?`)) return;
    try { await classService.delete(id); load(); } catch (err) { alert(err.response?.data?.message || 'Lỗi!'); }
  };

  // Student management
  const openStudentManager = (cls) => {
    setSelectedClass(cls);
    setAddStudentId('');
    setStudentModalOpen(true);
  };

  const handleAddStudent = async () => {
    if (!addStudentId) return alert('Vui lòng chọn học viên!');
    setStudentLoading(true);
    try {
      await classService.addStudent(selectedClass._id, addStudentId);
      setAddStudentId('');
      load();
      // Refresh selected class
      const res = await classService.getById(selectedClass._id);
      setSelectedClass(res.data.class || res.data);
    } catch (err) { alert(err.response?.data?.message || 'Lỗi thêm học viên!'); }
    finally { setStudentLoading(false); }
  };

  const handleRemoveStudent = async (studentId, studentName) => {
    if (!confirm(`Xóa "${studentName}" khỏi lớp?`)) return;
    setStudentLoading(true);
    try {
      await classService.removeStudent(selectedClass._id, studentId);
      load();
      const res = await classService.getById(selectedClass._id);
      setSelectedClass(res.data.class || res.data);
    } catch (err) { alert(err.response?.data?.message || 'Lỗi xóa học viên!'); }
    finally { setStudentLoading(false); }
  };

  const statusMap = { active: { label: 'Hoạt động', v: 'success' }, upcoming: { label: 'Sắp tới', v: 'warning' }, finished: { label: 'Kết thúc', v: 'default' } };

  // Get students NOT already in selected class
  const availableStudents = selectedClass
    ? allStudents.filter(s => !selectedClass.students?.some(cs => (cs._id || cs) === s._id))
    : [];

  const columns = [
    { key: 'name', title: 'Tên lớp' },
    { key: 'course', title: 'Khóa học', render: (val) => val?.title || '—' },
    { key: 'teacher', title: 'Giảng viên', render: (val) => val?.name || '—' },
    { key: 'students', title: 'Sĩ số', render: (val, row) => (
      <button 
        onClick={() => openStudentManager(row)}
        className="text-primary hover:underline font-medium cursor-pointer"
        title="Quản lý học viên"
      >
        {val?.length || 0}/{row.maxStudents}
      </button>
    )},
    { key: 'status', title: 'Trạng thái', render: (val) => <Badge variant={statusMap[val]?.v}>{statusMap[val]?.label}</Badge> },
    {
      key: '_id', title: '',
      render: (_, row) => (
        <div className="flex gap-1">
          <button onClick={() => openEdit(row)} className="p-1.5 text-gray-400 hover:text-primary hover:bg-blue-50 rounded-lg transition-colors cursor-pointer" title="Sửa lớp"><Pencil className="w-4 h-4" /></button>
          <button onClick={() => openStudentManager(row)} className="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors cursor-pointer" title="Quản lý học viên"><Users className="w-4 h-4" /></button>
          <button onClick={() => handleDelete(row._id, row.name)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer" title="Xóa lớp"><Trash2 className="w-4 h-4" /></button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Quản lý Lớp học</h1>
          <p className="text-gray-500 mt-1">{classes.length} lớp</p>
        </div>
        <Button onClick={openCreate}><Plus className="w-4 h-4" /> Tạo lớp</Button>
      </div>

      <Table columns={columns} data={classes} loading={loading} />

      {/* Modal Tạo / Sửa Lớp */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Sửa lớp học' : 'Tạo lớp học mới'}>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input label="Tên lớp *" error={errors.name?.message} {...register('name', { required: 'Bắt buộc' })} />
          <Select label="Khóa học *" options={[{ value: '', label: '-- Chọn khóa học --' }, ...courses.map((c) => ({ value: c._id, label: c.title }))]} {...register('course', { required: 'Bắt buộc' })} />
          <Select label="Giảng viên" options={[{ value: '', label: '-- Chọn GV --' }, ...teachers.map((t) => ({ value: t._id, label: t.name }))]} {...register('teacher')} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Sĩ số tối đa" type="number" {...register('maxStudents')} />
            <Select label="Trạng thái" options={[
              { value: 'upcoming', label: 'Sắp tới' },
              { value: 'active', label: 'Hoạt động' },
              { value: 'finished', label: 'Kết thúc' },
            ]} {...register('status')} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>Hủy</Button>
            <Button type="submit" loading={saving}>{editing ? 'Lưu thay đổi' : 'Tạo'}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Quản lý Học Viên */}
      <Modal isOpen={studentModalOpen} onClose={() => setStudentModalOpen(false)} title={`Quản lý HV — ${selectedClass?.name || ''}`} size="lg">
        {selectedClass && (
          <div className="space-y-6">
            {/* Add Student */}
            <div className="flex gap-2">
              <select
                className="flex-1 px-3 py-2 rounded-lg border border-gray-300 text-sm"
                value={addStudentId}
                onChange={(e) => setAddStudentId(e.target.value)}
              >
                <option value="">-- Chọn học viên để thêm --</option>
                {availableStudents.map((s) => (
                  <option key={s._id} value={s._id}>{s.name} ({s.email})</option>
                ))}
              </select>
              <Button onClick={handleAddStudent} loading={studentLoading} disabled={!addStudentId}>
                <UserPlus className="w-4 h-4" /> Thêm
              </Button>
            </div>

            {/* Current Students */}
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-3">
                Danh sách học viên ({selectedClass.students?.length || 0}/{selectedClass.maxStudents})
              </h4>
              {selectedClass.students?.length > 0 ? (
                <div className="space-y-2 max-h-[300px] overflow-y-auto">
                  {selectedClass.students.map((s) => {
                    const student = typeof s === 'object' ? s : allStudents.find(st => st._id === s);
                    return (
                      <div key={student?._id || s} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                        <div>
                          <p className="text-sm font-medium text-gray-900">{student?.name || 'N/A'}</p>
                          <p className="text-xs text-gray-500">{student?.email || ''}</p>
                        </div>
                        <button
                          onClick={() => handleRemoveStudent(student?._id || s, student?.name)}
                          className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          title="Xóa khỏi lớp"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-gray-400 text-center py-6 bg-gray-50 rounded-lg">Chưa có học viên nào trong lớp.</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
