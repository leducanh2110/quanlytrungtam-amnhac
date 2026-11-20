import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context.js';

export function ProtectedRoute({ children, roles }) {
  const { isAuthenticated, user, loading, sessionError, retrySession } = useAuth();
  const location = useLocation();

  if (loading) {
    if (sessionError) return <div role="alert" className="p-8 space-y-3"><p>{sessionError}</p><button type="button" className="text-blue-700 underline" onClick={retrySession}>Xác minh lại tài khoản</button></div>;
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;

  if (roles && !roles.includes(user?.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
