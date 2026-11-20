import { useEffect, useState } from 'react';
import { Button } from '../../../components/ui/index.jsx';
import { lectureService } from '../api/lectures.js';

export default function LectureVideoPlayer({ courseId, lesson, admin = false, onEnded }) {
  const [state, setState] = useState({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    if (lesson.hasUploadedVideo) lectureService.playback(courseId, lesson._id, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setState({ url: data.url }); })
      .catch(error => { if (!controller.signal.aborted) setState({ error: error.response?.data?.message || 'Không thể mở video. Vui lòng thử lại.', blocked: [401, 403, 404].includes(error.response?.status) }); });
    const check = async () => {
      try { await (admin ? lectureService.adminContent(courseId) : lectureService.content(courseId)); }
      catch (error) { if (active && [401, 403, 404].includes(error.response?.status)) { controller.abort(); setState({ error: error.response?.data?.message || 'Bạn không còn quyền xem bài giảng.', blocked: true }); } }
    };
    const timer = setInterval(check, 30000); window.addEventListener('focus', check);
    return () => { active = false; controller.abort(); clearInterval(timer); window.removeEventListener('focus', check); };
  }, [courseId, lesson._id, lesson.hasUploadedVideo, attempt, admin]);
  const retry = () => { setState({ loading: true }); setAttempt(value => value + 1); };
  if (state.error) return <div role="alert" className="rounded-xl bg-amber-50 p-5 text-amber-900 space-y-3"><p>{state.error}</p>{!state.blocked && <p className="text-sm">Nếu file chưa phát được, hãy dùng video MP4 với codec H.264/AAC hoặc thử trình duyệt khác.</p>}<Button variant="secondary" size="sm" onClick={retry}>Tải lại video</Button></div>;
  if (!lesson.hasUploadedVideo) {
    return lesson.videoUrl ? <div className="space-y-3">
      {/\.(mp4|webm|ogg)(\?|$)/i.test(lesson.videoUrl) && <video key={lesson._id} src={lesson.videoUrl} controls playsInline preload="metadata" onEnded={onEnded} className="w-full aspect-video rounded-xl bg-black" />}
      <a className="text-blue-700 underline" href={lesson.videoUrl} target="_blank" rel="noreferrer">Mở video bài giảng</a>
    </div> : <p className="p-6 rounded-xl bg-slate-50 text-slate-500">Video bài giảng đang được cập nhật.</p>;
  }
  return state.loading ? <p role="status" className="py-16 text-center text-slate-500">Đang mở video...</p> : <video key={`${lesson._id}-${attempt}`} aria-label={`Video bài giảng: ${lesson.title}`} src={state.url} controls playsInline preload="metadata" onEnded={onEnded} onError={() => setState({ error: 'Không thể phát video hoặc phiên xem đã hết hạn. Hãy tải lại video.' })} className="w-full max-h-[65dvh] aspect-video rounded-xl bg-black" />;
}
