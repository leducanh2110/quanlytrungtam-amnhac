import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, ChevronLeft, CheckCircle2, FolderOpen, PlayCircle } from 'lucide-react';
import { Button, Card } from '../../../components/ui/index.jsx';
import LearningProgress from '../components/LearningProgress.jsx';
import LectureVideoPlayer from '../components/LectureVideoPlayer.jsx';
import { CourseMaterials } from '../../materials/components/MaterialActions.jsx';
import { lectureService } from '../api/lectures.js';
import { progressService } from '../api/progress.js';
import useRemoteData from '../../../hooks/useRemoteData.js';

function LectureRoom({ courseId, back }) {
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState('');
  const [progressOverride, setProgressOverride] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fetchContent = useCallback(async () => {
    const { data } = await lectureService.content(courseId);
    const progress = await progressService.getProgress(data.enrollmentId);
    return { data: { ...data, progress: progress.data } };
  }, [courseId]);
  const result = useRemoteData(`${courseId}:${revision}`, fetchContent);
  const content = result.data;
  const progress = progressOverride || content?.progress;
  const lessons = content?.chapters.flatMap(chapter => chapter.lessons) || [];
  const current = lessons.find(lesson => lesson._id === selected) || lessons.find(lesson => !progress?.completedLessons.includes(lesson._id)) || lessons[0];
  const index = lessons.indexOf(current);
  const complete = !!current && !!progress?.completedLessons.includes(current._id);
  const mark = async (done, next = false) => {
    if (!current || busy) return;
    setBusy(true); setError('');
    try {
      const { data } = await (done ? progressService.markComplete(content.enrollmentId, current._id) : progressService.markIncomplete(content.enrollmentId, current._id));
      setProgressOverride(data);
      setSelected(next && lessons[index + 1] ? lessons[index + 1]._id : current._id);
    } catch (err) { setError(err.response?.data?.message || 'Không thể lưu tiến độ. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-5">
    <Button variant="ghost" onClick={back}><ChevronLeft className="w-4 h-4" />Tất cả khóa tự học</Button>
    {result.loading ? <p role="status">Đang tải bài giảng...</p> : result.error ? <Card className="p-6 space-y-3"><p role="alert" className="text-red-600">{result.error}</p><Button variant="secondary" onClick={() => setRevision(value => value + 1)}>Tải lại bài giảng</Button><Link className="block text-blue-700 underline" to="/student/orders">Kiểm tra đơn hàng</Link></Card> : content && <>
      <PageHeader title={<>{content.title}</>} description={<>{content.chapters.length} chương · {lessons.length} bài giảng</>} />
      <LearningProgress progress={progress} />
      <div className="grid xl:grid-cols-[280px_minmax(0,1fr)] gap-6 items-start">
        <Card className="p-0 !bg-transparent !border-0 space-y-2 xl:sticky xl:top-24 xl:max-h-[75dvh] xl:overflow-y-auto" aria-label="Danh sách chương và bài giảng">
          {!content.chapters.length && <p className="p-3 text-slate-500">Admin đang chuẩn bị chương và video.</p>}
          {content.chapters.map((chapter, chapterIndex) => <details key={chapter._id} open className="border-b border-border pb-2">
            <summary className="px-2 py-4 cursor-pointer font-medium text-sm break-words">{chapterIndex + 1}. {chapter.title} <span className="text-slate-400 font-normal">({chapter.lessons.length})</span></summary>
            {!chapter.lessons.length && <p className="px-3 pb-3 text-sm text-slate-500">Chưa có video trong chương này.</p>}
            {chapter.lessons.map(lesson => <button key={lesson._id} type="button" disabled={busy} aria-current={current?._id === lesson._id ? 'step' : undefined} onClick={() => { setSelected(lesson._id); setError(''); }} className={`w-full flex gap-2 items-start p-3 text-left text-sm cursor-pointer rounded-lg ${current?._id === lesson._id ? 'bg-blue-50 text-blue-700' : 'hover:bg-slate-50 text-slate-600'}`}>
              {progress?.completedLessons.includes(lesson._id) ? <CheckCircle2 className="w-4 h-4 shrink-0 text-green-600 mt-0.5" /> : <PlayCircle className="w-4 h-4 shrink-0 mt-0.5" />}<span className="break-words min-w-0">{lesson.title}</span>
            </button>)}
          </details>)}
        </Card>
        <Card className="p-0 !bg-transparent !border-0 space-y-5 min-w-0">
          {current ? <>
            <h2 className="text-xl font-semibold break-words">{index + 1}. {current.title}</h2>
            <LectureVideoPlayer key={current._id} courseId={courseId} lesson={current} onEnded={() => { if (!complete) mark(true); }} />
            {error && <p role="alert" className="text-red-600">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" disabled={index === 0 || busy} onClick={() => setSelected(lessons[index - 1]._id)}>Bài trước</Button>
              <Button loading={busy} onClick={() => mark(true, index < lessons.length - 1)}>{index < lessons.length - 1 ? 'Hoàn thành & bài tiếp' : complete ? 'Đã hoàn thành bài học' : 'Đánh dấu hoàn thành'}</Button>
              {complete && <Button variant="ghost" disabled={busy} onClick={() => mark(false)}>Bỏ đánh dấu</Button>}
            </div>
            {current.resources?.map((resource, i) => <a key={i} className="block text-blue-700 underline break-words" href={resource.url} target="_blank" rel="noreferrer">{resource.title || 'Tài liệu bài giảng'}</a>)}
          </> : <p className="text-slate-500 py-10 text-center">Chưa có bài giảng. Hãy quay lại sau khi admin cập nhật video.</p>}
          <CourseMaterials key={courseId} courseId={courseId} />
        </Card>
      </div>
    </>}
  </div>;
}

export default function SelfStudyLectures() {
  const [params, setParams] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const result = useRemoteData(String(revision), lectureService.mine);
  const courses = [...(result.data || []).reduce((map, item) => {
    if (!map.has(item.course._id) || item.canStudy) map.set(item.course._id, item);
    return map;
  }, new Map()).values()];
  const courseId = params.get('course');
  if (courseId) return <LectureRoom key={courseId} courseId={courseId} back={() => setParams({})} />;
  return <div className="space-y-6">
    <PageHeader title={<>Bài giảng</>} eyebrow={<>Tự học theo lộ trình</>} description={<>Chọn khóa tự học đã đăng ký, mở chương và xem video bài giảng.</>} />
    {result.loading ? <p role="status">Đang tải khóa tự học...</p> : result.error ? <Card className="p-5"><p role="alert" className="text-red-600">{result.error}</p><Button variant="secondary" onClick={() => setRevision(value => value + 1)}>Tải lại khóa tự học</Button></Card> : !courses.length ? <Card className="p-8 text-center space-y-4"><BookOpen className="w-7 h-7 text-primary mx-auto" /><p>Bạn chưa đăng ký khóa tự học qua video.</p><Link className="text-blue-700 underline" to="/courses">Khám phá khóa tự học</Link></Card> : <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
      {courses.map(item => <Card key={item.course._id} className="p-5 sm:p-6 space-y-5 flex flex-col">
        <FolderOpen className="w-7 h-7 text-primary" /><h2 className="font-semibold text-xl break-words">{item.course.title}</h2><p className="text-sm text-slate-500">{item.canStudy ? 'Đã kích hoạt · Sẵn sàng vào học' : 'Cần thanh toán và kích hoạt trước khi học'}</p>
        {item.canStudy ? <Button className="self-start mt-auto" onClick={() => setParams({ course: item.course._id })}>Mở bài giảng</Button> : <Link className="text-blue-700 underline mt-auto" to={`/student/orders?enrollment=${item.enrollmentId}`}>Thanh toán & kích hoạt</Link>}
      </Card>)}
    </div>}
  </div>;
}
