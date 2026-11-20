import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useAuth } from '../../auth/context.js';
import { Card } from '../../../components/ui/index.jsx';
import { BookOpen, ClipboardList, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { progressService } from '../../lectures/api/progress.js';
import { Button } from '../../../components/ui/index.jsx';
import LearningProgress from '../../lectures/components/LearningProgress.jsx';
import { studentNavigation } from '../../auth/studentNavigation.js';
const DashboardOverview = lazy(() => import('./DashboardOverview.jsx'));

export default function Dashboard() {
  const auth = useAuth();
  const { user, isAdmin, isTeacher, isStudent, hasSelfPaced } = auth;
  const [progress, setProgress] = useState([]);
  const [progressError, setProgressError] = useState('');
  const [progressLoading, setProgressLoading] = useState(true);
  const loadProgress = useCallback(async () => {
    if (!isStudent || !hasSelfPaced) return;
    setProgressLoading(true); setProgressError('');
    try { const { data } = await progressService.getAllProgress(); setProgress(data.filter(item => item.enrollmentType === 'online_self_paced')); }
    catch (err) { setProgressError(err.response?.data?.message || 'Không thể tải tiến độ.'); }
    finally { setProgressLoading(false); }
  }, [isStudent, hasSelfPaced]);
  useEffect(() => { loadProgress(); }, [loadProgress]);
  const completed = progress.filter(item => item.totalLessons > 0 && item.completedCount === item.totalLessons).length;

  const cards = [];

  if (isAdmin) {
    cards.push(
      { to: '/admin/users', icon: TrendingUp, label: 'Quản lý người dùng', desc: 'Xem và quản lý tài khoản' },
      { to: '/admin/courses', icon: BookOpen, label: 'Khóa học', desc: 'Quản lý khóa học' },

    );
  } else if (isTeacher) {
    cards.push(
      { to: '/teacher/classes', icon: BookOpen, label: 'Lớp đang dạy', desc: 'Xem các lớp bạn phụ trách' },
      { to: '/teacher/assignments', icon: ClipboardList, label: 'Bài tập', desc: 'Quản lý bài tập' },
    );
  } else {
    cards.push(...studentNavigation(auth).filter(item => item.to !== '/dashboard'));
  }

  return (
    <div>
      <PageHeader title={<>Xin chào, {user?.name}</>} eyebrow={<>DAT music center</>} description={<>Chào mừng bạn quay lại!</>} />

      {isAdmin && <Suspense fallback={<p role="status" className="py-8 text-slate-500">Đang tải thống kê...</p>}><DashboardOverview /></Suspense>}

      {isStudent && hasSelfPaced && <Card className="p-6 mb-6 space-y-5">
        <h2 className="text-xl font-semibold">Tổng quan tiến độ</h2>
        {progressLoading ? <p role="status">Đang tải tiến độ...</p> : progressError ? <div role="alert"><p className="text-red-600">{progressError}</p><Button variant="secondary" onClick={loadProgress}>Thử lại</Button></div> : <>
          <div className="grid sm:grid-cols-3 gap-4">{[
            ['Khóa đang học', progress.length - completed], ['Khóa đã hoàn thành', completed],
            ['Bài hoàn thành tuần này', progress.reduce((sum, item) => sum + item.completedThisWeek, 0)],
          ].map(([label, value]) => <div key={label} className="border-l-2 border-border pl-4 py-2"><p className="text-3xl font-semibold tracking-tight text-slate-900">{value}</p><p className="text-sm text-gray-600">{label}</p></div>)}</div>
          {progress.length ? progress.slice(0, 3).map(item => <Link key={item.enrollment} to={`/student/lectures?course=${item.course._id}`} className="block space-y-2"><h3 className="font-medium text-blue-700">{item.course.title}</h3><LearningProgress progress={item} /></Link>) : <p className="text-gray-500">Kích hoạt khóa tự học để bắt đầu theo dõi tiến độ.</p>}
        </>}
      </Card>}

      <div className="border-t border-border pt-6"><h2 className="text-sm font-medium text-slate-500 mb-4">Truy cập nhanh</h2><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {cards.map((card) => (
          <Link key={card.to} to={card.to}>
            <Card hover className="p-4 group flex items-center gap-4 h-full">
              <card.icon className="w-5 h-5 text-primary shrink-0 transition-colors" />
              <div><h3 className="font-medium text-sm text-gray-900">{card.label}</h3>
              <p className="text-xs text-gray-500 mt-1">{card.desc}</p></div>
            </Card>
          </Link>
        ))}
      </div></div>
    </div>
  );
}
