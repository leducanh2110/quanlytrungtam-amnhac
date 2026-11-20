import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useState, useEffect } from 'react';
import { Card, Badge, Skeleton, Button, Modal, Input, Select } from '../../../components/ui/index.jsx';
import { classService } from '../../classes/api/class.js';
import { assignmentService } from '../api/assignment.js';
import { submissionService } from '../api/submission.js';
import { useForm } from 'react-hook-form';
import { Plus, ClipboardList, Eye, CheckCircle2, Clock, AlertCircle } from 'lucide-react';

export default function TeacherAssignments() {
  const [classes, setClasses] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Create Assignment
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const { register, handleSubmit, reset, formState: { errors } } = useForm();

  // View Submissions
  const [submissionsModalOpen, setSubmissionsModalOpen] = useState(false);
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [subsLoading, setSubsLoading] = useState(false);

  // Grade
  const [gradeModalOpen, setGradeModalOpen] = useState(false);
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [gradeValue, setGradeValue] = useState('');
  const [gradeFeedback, setGradeFeedback] = useState('');
  const [grading, setGrading] = useState(false);

  const loadData = async () => {
    setLoading(true); setLoadError('');
    try {
      const res = await classService.getTeaching(), cls = res.data.classes || [];
      setClasses(cls);
      const results = await Promise.allSettled(cls.map(c => assignmentService.getByClass(c._id).then(({data}) => (data.assignments || []).map(a => ({...a, className:c.name, classId:c._id})))));
      setAssignments(results.flatMap(result => result.status === 'fulfilled' ? result.value : []));
      if (results.some(result => result.status === 'rejected')) setLoadError('Chưa tải được bài tập của một số lớp. Vui lòng thử lại.');
    } catch { setLoadError('Không thể tải bài tập. Vui lòng thử lại.'); }
    finally { setLoading(false); }
  };

  useEffect(() => { loadData(); }, []);

  // Create Assignment
  const openCreateModal = () => {
    reset({ title: '', description: '', class: '', dueDate: '' });
    setCreateModalOpen(true);
  };

  const onCreateAssignment = async (data) => {
    setCreating(true);
    try {
      await assignmentService.create({
        title: data.title,
        description: data.description,
        class: data.class,
        dueDate: data.dueDate,
      });
      setCreateModalOpen(false);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Lỗi tạo bài tập!');
    } finally { setCreating(false); }
  };

  // View Submissions
  const openSubmissions = async (assignment) => {
    setSelectedAssignment(assignment);
    setSubsLoading(true);
    setSubmissionsModalOpen(true);
    try {
      const res = await submissionService.getByAssignment(assignment._id);
      setSubmissions(res.data.submissions || res.data || []);
    } catch (err) {
      console.error(err);
      setSubmissions([]);
    } finally { setSubsLoading(false); }
  };

  // Grade
  const openGradeModal = (sub) => {
    setSelectedSubmission(sub);
    setGradeValue(sub.grade ?? '');
    setGradeFeedback(sub.feedback || '');
    setGradeModalOpen(true);
  };

  const handleGrade = async (e) => {
    e.preventDefault();
    if (gradeValue === '' || gradeValue === null) return alert('Vui lòng nhập điểm!');

    setGrading(true);
    try {
      await submissionService.grade(selectedSubmission._id, {
        grade: parseFloat(gradeValue),
        feedback: gradeFeedback,
      });
      setGradeModalOpen(false);
      // Refresh submissions
      openSubmissions(selectedAssignment);
    } catch (err) {
      alert(err.response?.data?.message || 'Lỗi chấm điểm!');
    } finally { setGrading(false); }
  };

  const isOverdue = (date) => new Date(date) < new Date();

  return (
    <div>
      <PageHeader title={<>Bài tập đã giao</>} description={<>{assignments.length} bài tập</>} actions={<><Button onClick={openCreateModal}>
          <Plus className="w-4 h-4" /> Tạo bài tập
        </Button></>} />

      {loadError && <div role="alert" className="mb-5 rounded-lg border border-border p-4 text-sm text-red-600"><p>{loadError}</p><Button variant="secondary" disabled={loading} onClick={loadData}>Thử lại</Button></div>}
      {loading ? (
        <div className="space-y-3">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : loadError && assignments.length === 0 ? null : assignments.length === 0 ? (
        <Card className="p-8 text-center text-gray-400">
          <ClipboardList className="w-12 h-12 mx-auto mb-3 text-gray-300" />
          <p>Chưa có bài tập nào. Hãy tạo bài tập đầu tiên!</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {assignments.map((a) => (
            <Card key={a._id} className="p-4 hover:border-slate-300 transition-colors">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <h3 className="font-medium text-gray-900">{a.title}</h3>
                    <Badge variant={a.status === 'active' ? 'success' : 'default'}>
                      {a.status === 'active' ? 'Đang mở' : 'Đã đóng'}
                    </Badge>
                    {isOverdue(a.dueDate) && a.status === 'active' && (
                      <Badge variant="danger">Quá hạn</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-4 text-xs text-gray-400">
                    <span>Lớp: <span className="text-gray-600 font-medium">{a.className || a.class?.name}</span></span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Hạn: {new Date(a.dueDate).toLocaleString('vi-VN')}
                    </span>
                  </div>
                  {a.description && (
                    <p className="text-sm text-gray-500 mt-2 bg-gray-50 p-2 rounded">{a.description}</p>
                  )}
                </div>
                <div className="shrink-0 ml-4">
                  <Button size="sm" variant="outline" onClick={() => openSubmissions(a)} className="flex items-center gap-1.5">
                    <Eye className="w-4 h-4" /> Xem bài nộp
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Tạo Bài Tập */}
      <Modal isOpen={createModalOpen} onClose={() => setCreateModalOpen(false)} title="Tạo bài tập mới">
        <form onSubmit={handleSubmit(onCreateAssignment)} className="space-y-4">
          <Input
            label="Tiêu đề bài tập *"
            placeholder="VD: Bài tập tuần 3 - Fingerstyle"
            error={errors.title?.message}
            {...register('title', { required: 'Vui lòng nhập tiêu đề' })}
          />
          <div className="space-y-1">
            <label className="block text-sm font-medium text-gray-700">Mô tả / Yêu cầu</label>
            <textarea
              className="w-full border border-gray-300 rounded-lg p-3 text-sm min-h-[80px] focus:ring-1 focus:ring-primary focus:outline-none"
              placeholder="Mô tả chi tiết yêu cầu bài tập..."
              {...register('description')}
            />
          </div>
          <Select
            label="Lớp học *"
            options={[
              { value: '', label: '-- Chọn lớp --' },
              ...classes.map((c) => ({ value: c._id, label: c.name })),
            ]}
            error={errors.class?.message}
            {...register('class', { required: 'Vui lòng chọn lớp' })}
          />
          <Input
            label="Hạn nộp *"
            type="datetime-local"
            error={errors.dueDate?.message}
            {...register('dueDate', { required: 'Vui lòng chọn hạn nộp' })}
          />
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button variant="secondary" type="button" onClick={() => setCreateModalOpen(false)}>Hủy</Button>
            <Button type="submit" loading={creating}>Tạo bài tập</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Xem Bài Nộp */}
      <Modal isOpen={submissionsModalOpen} onClose={() => setSubmissionsModalOpen(false)} title={`Bài nộp — ${selectedAssignment?.title || ''}`} size="lg">
        {subsLoading ? (
          <div className="space-y-3">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
        ) : submissions.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            <AlertCircle className="w-10 h-10 mx-auto mb-2 text-gray-300" />
            <p>Chưa có học viên nào nộp bài.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {submissions.map((sub) => (
              <div key={sub._id} className="p-4 border border-gray-100 rounded-xl hover:bg-gray-50 transition-colors">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="font-medium text-gray-900 text-sm">{sub.student?.name || 'Ẩn danh'}</p>
                      <Badge variant={sub.status === 'graded' ? 'success' : sub.isLate ? 'danger' : 'warning'}>
                        {sub.status === 'graded'
                          ? `Đã chấm: ${sub.grade}/10`
                          : sub.isLate
                          ? 'Nộp muộn'
                          : 'Chờ chấm'}
                      </Badge>
                    </div>
                    <p className="text-xs text-gray-400 mb-2">
                      Nộp lúc: {new Date(sub.submittedAt || sub.createdAt).toLocaleString('vi-VN')}
                    </p>
                    {sub.content && (
                      <div className="text-sm text-gray-600 bg-white border border-gray-100 p-3 rounded-lg mt-2 whitespace-pre-wrap">
                        {sub.content}
                      </div>
                    )}
                    {sub.attachmentLinks?.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {sub.attachmentLinks.map((link, i) => (
                          <a key={i} href={link} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline bg-blue-50 px-2 py-1 rounded">
                            📎 Link {i + 1}
                          </a>
                        ))}
                      </div>
                    )}
                    {sub.feedback && (
                      <div className="mt-2 text-sm bg-green-50 text-green-800 p-2 rounded-lg border border-green-100">
                        <span className="font-medium">Nhận xét:</span> {sub.feedback}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 ml-4">
                    <Button size="sm" variant={sub.status === 'graded' ? 'outline' : 'primary'} onClick={() => openGradeModal(sub)} className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      {sub.status === 'graded' ? 'Sửa điểm' : 'Chấm điểm'}
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Modal Chấm Điểm */}
      <Modal isOpen={gradeModalOpen} onClose={() => !grading && setGradeModalOpen(false)} title="Chấm điểm bài nộp">
        {selectedSubmission && (
          <form onSubmit={handleGrade} className="space-y-4">
            <div className="bg-blue-50 p-3 rounded-lg border border-blue-100">
              <p className="text-sm text-blue-900 font-medium">
                Học viên: {selectedSubmission.student?.name || 'N/A'}
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Điểm (0 - 10) *</label>
              <input
                type="number"
                className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-primary/20 focus:outline-none"
                min="0"
                max="10"
                step="0.5"
                value={gradeValue}
                onChange={(e) => setGradeValue(e.target.value)}
                required
                placeholder="VD: 8.5"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Nhận xét (tùy chọn)</label>
              <textarea
                className="w-full border border-gray-300 rounded-lg p-3 text-sm min-h-[80px] focus:ring-1 focus:ring-primary focus:outline-none"
                placeholder="VD: Bài làm tốt, cần cải thiện nhịp điệu..."
                value={gradeFeedback}
                onChange={(e) => setGradeFeedback(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setGradeModalOpen(false)} disabled={grading}>Hủy</Button>
              <Button type="submit" loading={grading}>Lưu điểm</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
