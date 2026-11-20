import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/context.js';
import LearningRoute from '../../auth/components/LearningRoute.jsx';
import Consultations from '../../enrollments/pages/Consultations.jsx';
import Messenger from './Messenger.jsx';

export default function Messages() {
  const [params] = useSearchParams();
  const { isAdmin, isStudent, hasEnrollment } = useAuth();
  const advising = params.get('view') === 'classes';
  const canAdvise = isAdmin || (isStudent && hasEnrollment);
  return <div className="space-y-6" style={{ '--chat-offset': canAdvise ? '360px' : '280px' }}>
    {(canAdvise || (advising && isStudent)) && <nav aria-label="Chức năng tin nhắn" className="flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white p-2">
      <Link to="/consultations" aria-current={!advising ? 'page' : undefined} className={`px-4 py-2.5 rounded-xl text-sm font-semibold ${!advising ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'}`}>Trò chuyện</Link>
      <Link to="/consultations?view=classes" aria-current={advising ? 'page' : undefined} className={`px-4 py-2.5 rounded-xl text-sm font-semibold ${advising ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50'}`}>Tư vấn & xếp lớp online</Link>
    </nav>}
    {advising && (isAdmin || isStudent) ? <LearningRoute><Consultations /></LearningRoute> : <Messenger />}
  </div>;
}

export function LegacyConsultationRedirect() {
  const [params] = useSearchParams();
  const target = new URLSearchParams(params);
  target.set('view', 'classes');
  return <Navigate replace to={`/consultations?${target}`} />;
}
