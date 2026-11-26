import { useCallback, useState } from 'react';
import { PlayCircle } from 'lucide-react';
import { Button, Card } from '../../../components/ui/index.jsx';
import TrialVideoPlayer from './TrialVideoPlayer.jsx';
import { lectureService } from '../../lectures/api/lectures.js';
import useRemoteData from '../../../hooks/useRemoteData.js';

export default function PublicCourseTrial({ courseId }) {
  const [revision, setRevision] = useState(0);
  const fetchTrial = useCallback(config => lectureService.trial(courseId, config), [courseId]);
  const result = useRemoteData(`${courseId}:${revision}`, fetchTrial);
  if (result.loading) return <p role="status" className="text-sm text-slate-500">Đang tải video học thử...</p>;
  if (result.error) return <Card className="p-5 space-y-3"><p className="text-sm text-slate-500">Chưa tải được video học thử.</p><Button variant="secondary" onClick={() => setRevision(value => value + 1)}>Tải lại phần học thử</Button></Card>;
  const trial = result.data?.trial;
  if (!trial) return null;
  return <section aria-labelledby="course-trial-heading" className="grid lg:grid-cols-[1fr_2fr] gap-6 lg:gap-10 items-start border border-border rounded-lg p-5 sm:p-7 bg-surface-muted">
    <div><p className="eyebrow flex items-center gap-2"><PlayCircle className="w-4 h-4" />Trải nghiệm trước khi đăng ký</p><h2 id="course-trial-heading" className="text-2xl font-semibold mt-3">Học thử miễn phí</h2><p className="mt-3 text-slate-500">{trial.title}</p><p className="text-sm mt-4 text-slate-500">Xem một bài học để cảm nhận cách giảng dạy. Bạn có thể xem ngay, không cần đăng nhập.</p></div>
    <div className="min-w-0"><TrialVideoPlayer key={trial.url} trial={trial} /></div>
  </section>;
}
