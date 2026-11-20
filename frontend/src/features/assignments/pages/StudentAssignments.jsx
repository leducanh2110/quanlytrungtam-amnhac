import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useState, useEffect } from 'react';
import { Card, Badge, Skeleton, Button, Modal, Input } from '../../../components/ui/index.jsx';
import { assignmentService } from '../api/assignment.js';
import { submissionService } from '../api/submission.js';
import { Clock, FileText, Send, CheckCircle2 } from 'lucide-react';

export default function StudentAssignments() {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Submission Form State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [content, setContent] = useState('');
  const [link, setLink] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // We need to fetch both assignments AND submissions to know what's submitted
  const [submissions, setSubmissions] = useState([]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [assRes, subRes] = await Promise.all([
        assignmentService.getMy(),
        submissionService.getMy()
      ]);
      setAssignments(assRes.data.assignments || assRes.data || []);
      setSubmissions(subRes.data.submissions || subRes.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const isOverdue = (date) => new Date(date) < new Date();

  // Find if assignment has been submitted
  const getSubmissionForAssignment = (assignmentId) => {
    return submissions.find(s => s.assignment?._id === assignmentId || s.assignment === assignmentId);
  };

  const handleOpenSubmit = (a) => {
    setSelectedAssignment(a);
    setContent('');
    setLink('');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!content.trim() && !link.trim()) return alert('Vui lòng nhập nội dung hoặc đính kèm link Drive/Video!');

    setSubmitting(true);
    try {
      const data = {
        assignment: selectedAssignment._id,
        content: content,
        attachmentLinks: link.split(',').map(l => l.trim()).filter(Boolean)
      };

      await submissionService.submit(data);
      alert('Nộp bài thành công!');
      setIsModalOpen(false);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Lỗi nộp bài');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader title={<>Bài tập của tôi</>} description={<>Hoàn thành bài tập để được giáo viên chấm điểm</>} />

      {loading ? (
        <div className="space-y-3">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
      ) : assignments.length === 0 ? (
        <Card className="p-8 text-center text-gray-400">Chưa có bài tập nào.</Card>
      ) : (
        <div className="space-y-4">
          {assignments.map((a) => {
            const submission = getSubmissionForAssignment(a._id);
            const isClosed = a.status === 'closed';
            const pastDue = isOverdue(a.dueDate);

            return (
              <Card key={a._id} className="p-5">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${submission ? 'bg-green-50 text-green-600' : 'bg-blue-50 text-primary'}`}>
                      {submission ? <CheckCircle2 className="w-6 h-6" /> : <FileText className="w-6 h-6" />}
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-900 text-lg">{a.title}</h3>
                      {a.class && <p className="text-sm text-gray-500 mt-0.5">Môn học: <span className="font-medium text-gray-700">{a.class.name}</span></p>}
                      {a.description && <p className="text-sm text-gray-600 mt-2 bg-gray-50 p-2 rounded-lg">{a.description}</p>}
                    </div>
                  </div>

                  <div className="flex flex-col items-end shrink-0 gap-2">
                    <div className="flex gap-2 items-center">
                      {submission ? (
                        <Badge variant="success">Đã nộp bài ({submission.status === 'graded' ? `Điểm: ${submission.grade}` : 'Chờ chấm'})</Badge>
                      ) : (
                        <Badge variant={isClosed ? 'default' : pastDue ? 'danger' : 'warning'}>
                          {isClosed ? 'Đã đóng' : pastDue ? 'Quá hạn' : 'Còn hạn nộp'}
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-gray-500 flex items-center gap-1">
                      <Clock className="w-4 h-4" />
                      Hạn: <span className={pastDue && !submission ? "text-red-500 font-medium" : ""}>{new Date(a.dueDate).toLocaleString('vi-VN')}</span>
                    </p>

                    {!submission && !isClosed && (
                      <Button onClick={() => handleOpenSubmit(a)} size="sm" className="mt-2 flex items-center gap-1.5 pl-3">
                        <Send className="w-4 h-4" /> Bắt đầu làm bài
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Nộp bài */}
      <Modal isOpen={isModalOpen} onClose={() => !submitting && setIsModalOpen(false)} title="Nộp bài tập" maxWidth="lg">
        {selectedAssignment && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="bg-blue-50 p-3 rounded-lg border border-blue-100">
               <p className="text-sm font-medium text-blue-900">Đang nộp cho: {selectedAssignment.title}</p>
            </div>

            <div className="space-y-1">
               <label className="block text-sm font-medium text-gray-700">Lời nhắn / Nội dung bài làm</label>
               <textarea
                  className="w-full border border-gray-300 rounded-lg p-3 text-sm min-h-[100px] focus:ring-1 focus:ring-primary focus:outline-none"
                  placeholder="Ghi chú cho giáo viên hoặc viết câu trả lời nội dung..."
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
               />
            </div>

            <Input
              label="Link đính kèm (Google Drive, Youtube...)"
              placeholder="VD: https://youtube.com/watch?v=..."
              value={link}
              onChange={(e) => setLink(e.target.value)}
              helperText="Nếu có nhiều link, phân cách bằng dấu phẩy (,)"
            />

            <div className="pt-4 flex flex-wrap justify-end gap-3">
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} disabled={submitting}>Hủy</Button>
              <Button type="submit" loading={submitting}>Nộp bài ngay</Button>
            </div>
          </form>
        )}
      </Modal>

    </div>
  );
}
