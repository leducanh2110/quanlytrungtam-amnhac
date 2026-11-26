import useRemoteData from '../../../hooks/useRemoteData.js';
import Pagination from '../../../components/Pagination.jsx';
import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useState, useEffect } from 'react';
import { Table, Button, Badge, Modal, Input, Select, Card } from '../../../components/ui/index.jsx';
import { classService } from '../api/class.js';
import { courseService } from '../../courses/api/course.js';
import { userService } from '../../users/api/user.js';
import { Controller, useForm, useFieldArray } from 'react-hook-form';
import { Plus, Pencil, Trash2, Users, UserPlus, UserMinus, Search } from 'lucide-react';

export default function ManageClasses() {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const { register, handleSubmit, reset, control, formState: { errors } } = useForm();
  const { fields: scheduleFields, append: appendSession, remove: removeSession } = useFieldArray({ control, name: 'schedule' });

  // Student Management
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [selectedClass, setSelectedClass] = useState(null);
  const [addStudentId, setAddStudentId] = useState('');
  const [studentLoading, setStudentLoading] = useState(false);

  const [query, setQuery] = useState(''), [page, setPage] = useState(1), [revision, setRevision] = useState(0), [optionRetry, setOptionRetry] = useState(0);
  const load = () => setRevision(value => value + 1);
  const fetchClasses = useCallback(async config => {
    const response = await classService.getAll({ page, limit: 20, ...(query ? { search: query } : {}) }, config);
    const lastPage = Math.max(1, response.data.totalPages ?? 1);
    if (!config.signal.aborted && page > lastPage) setPage(current => current === page ? lastPage : current);
    return response;
  }, [query, page]);
  const classResult = useRemoteData(JSON.stringify([query, page, revision]), fetchClasses);
  const classes = classResult.data?.classes || [], total = classResult.data?.total ?? classes.length, totalPages = classResult.data?.totalPages ?? 1;
  const loading = classResult.loading, loadError = classResult.error;
  const fetchOptions = useCallback(async config => {
    const [course, teacher] = await Promise.all([courseService.options(config), userService.options('teacher', config)]);
    return { data: { courses: course.data.courses || course.data, teachers: teacher.data.users || [] } };
  }, []);
  const options = useRemoteData(`class-options:${optionRetry}`, fetchOptions, modalOpen);
  const fetchStudents = useCallback(config => userService.options('student', config), []);
  const studentOptions = useRemoteData(`class-students:${optionRetry}`, fetchStudents, studentModalOpen);
  const courses = options.data?.courses || [], teachers = options.data?.teachers || [], allStudents = studentOptions.data?.users || [];
  useEffect(() => { const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300); return () => clearTimeout(timer); }, [search]);

  const openCreate = () => {
    setEditing(null);
    reset({ name: '', course: '', teacher: '', maxStudents: 10, status: 'upcoming', mode: 'offline', meetingUrl: '', schedule: [] });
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
      mode: cls.mode || 'offline',
      meetingUrl: cls.meetingUrl || '',
      schedule: cls.schedule || [],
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
  const filteredClasses = classes;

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
      <PageHeader title={<>Quản lý Lớp học</>} description={<>{total} lớp</>} actions={<><Button onClick={openCreate} disabled={loading || !!loadError}><Plus className="w-4 h-4" /> Tạo lớp</Button></>} />

      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 mb-5 flex flex-col sm:flex-row gap-4 sm:items-end">
        <Input label="Tìm kiếm lớp học" aria-label="Tìm kiếm lớp học" type="search" icon={Search} containerClassName="flex-1 min-w-0" maxLength={200} placeholder="Tên lớp, khóa học hoặc giảng viên..." value={search} onChange={e => setSearch(e.target.value)} />
        <Button variant="secondary" disabled={!search} onClick={() => setSearch('')}>Xóa tìm kiếm</Button>
      </div>
      {loadError ? <div role="alert" className="bg-red-50 text-red-700 rounded-xl p-4"><p>{loadError}</p><Button className="mt-3" variant="secondary" onClick={load}>Tải lại lớp học</Button></div> : <>
        {!loading && <p role="status" className="text-sm text-slate-500 mb-3">Tìm thấy {total} lớp học</p>}
        <Table columns={columns} data={filteredClasses} loading={loading} emptyMessage={search.trim() ? 'Không tìm thấy lớp học phù hợp. Hãy thay đổi hoặc xóa tìm kiếm.' : 'Chưa có lớp học nào.'} />
      </>}

      {/* Modal Tạo / Sửa Lớp */}
      <Pagination page={page} totalPages={totalPages} total={total} loading={loading} onChange={setPage} />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Sửa lớp học' : 'Tạo lớp học mới'}>
        {options.loading && <p role="status" className="mb-3 text-sm text-slate-500">Đang tải khóa học và giảng viên...</p>}
        {options.error && <div role="alert" className="mb-3 text-sm text-red-600"><p>{options.error}</p><Button variant="secondary" size="sm" onClick={() => setOptionRetry(value => value + 1)}>Tải lại lựa chọn</Button></div>}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input label="Tên lớp *" error={errors.name?.message} {...register('name', { required: 'Bắt buộc' })} />
          <Select label="Hình thức" options={[{ value: 'offline', label: 'Tại trung tâm' }, { value: 'online', label: 'Online' }]} {...register('mode')} />
          <Input label="Link phòng học online (HTTPS)" type="url" placeholder="https://meet.google.com/..." {...register('meetingUrl')} />
          <fieldset className="space-y-3"><legend className="font-medium text-sm mb-2">Lịch học</legend>
            {scheduleFields.map((field, index) => <div key={field.id} className="flex flex-wrap items-end gap-2">
              <Select label="Thứ" options={[['Monday', 'Thứ 2'], ['Tuesday', 'Thứ 3'], ['Wednesday', 'Thứ 4'], ['Thursday', 'Thứ 5'], ['Friday', 'Thứ 6'], ['Saturday', 'Thứ 7'], ['Sunday', 'Chủ nhật']].map(([value, label]) => ({ value, label }))} {...register(`schedule.${index}.day`)} />
              <Input label="Giờ học" type="time" required {...register(`schedule.${index}.time`)} />
              <Button type="button" variant="ghost" onClick={() => removeSession(index)}>Xóa buổi</Button>
            </div>)}
            <Button type="button" variant="outline" onClick={() => appendSession({ day: 'Monday', time: '19:00', room: '' })}>Thêm buổi học</Button>
          </fieldset>
          <Controller name="course" control={control} rules={{ required: 'Bắt buộc' }} render={({ field }) => <Select label="Khóa học *" options={[{ value: '', label: '-- Chọn khóa học --' }, ...courses.map((c) => ({ value: c._id, label: c.title }))]} {...field} value={field.value || ''} />} />
          <Controller name="teacher" control={control} render={({ field }) => <Select label="Giảng viên" options={[{ value: '', label: '-- Chọn GV --' }, ...teachers.map((t) => ({ value: t._id, label: t.name }))]} {...field} value={field.value || ''} />} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Sĩ số tối đa" type="number" {...register('maxStudents')} />
            <Select label="Trạng thái" options={[
              { value: 'upcoming', label: 'Sắp tới' },
              { value: 'active', label: 'Hoạt động' },
              { value: 'finished', label: 'Kết thúc' },
            ]} {...register('status')} />
          </div>
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>Hủy</Button>
            <Button type="submit" loading={saving} disabled={options.loading || !!options.error}>{editing ? 'Lưu thay đổi' : 'Tạo'}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Quản lý Học Viên */}
      <Modal isOpen={studentModalOpen} onClose={() => setStudentModalOpen(false)} title={`Quản lý HV — ${selectedClass?.name || ''}`} size="lg">
        {studentOptions.loading && <p role="status" className="mb-3 text-sm text-slate-500">Đang tải danh sách học viên...</p>}
        {studentOptions.error && <div role="alert" className="mb-3 text-sm text-red-600"><p>{studentOptions.error}</p><Button variant="secondary" size="sm" onClick={() => setOptionRetry(value => value + 1)}>Tải lại học viên</Button></div>}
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
              <Button onClick={handleAddStudent} loading={studentLoading} disabled={!addStudentId || studentOptions.loading || !!studentOptions.error}>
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
