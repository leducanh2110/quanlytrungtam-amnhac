import { Navigate } from 'react-router-dom';
import { useAuth } from '../context.js';
import { Button } from '../../../components/ui/index.jsx';

export default function LearningRoute({ children, feature }) {
  const { isAdmin, isTeacher, hasEnrollment, hasSelfPaced, hasLiveLearning, canPayTuition, accessLoading, accessError, refreshLearningAccess } = useAuth();
  if (isAdmin || isTeacher) return children;
  if (accessLoading) return <p role="status" className="p-8 text-slate-500">Đang kiểm tra đăng ký khóa học...</p>;
  if (accessError) return <div role="alert" className="p-8 space-y-4"><p>{accessError}</p><Button onClick={refreshLearningAccess}>Thử lại</Button></div>;
  const allowed = feature === 'selfPaced' ? hasSelfPaced : feature === 'live' ? hasLiveLearning : feature === 'tuition' ? canPayTuition : hasEnrollment;
  return allowed ? children : <Navigate to={hasEnrollment ? '/dashboard' : '/student/orders'} replace />;
}
