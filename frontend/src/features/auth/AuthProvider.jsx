import { Fragment, useState, useEffect, useCallback, useRef } from 'react';
import { authService } from './api/auth.js';
import { apiSession, invalidateApiSession, requireCurrentSession, setApiToken } from '../../lib/session.js';
import { clearPurchaseSession, syncPurchaseSession } from '../tabs/purchaseSession.js';
import { clearCartSession, prepareCartLogin, completeCartLogin } from '../cart/cartStorage.js';

import { AuthContext } from './context.js';

function readSession() {
  syncPurchaseSession();
  try {
    const token = apiSession().token;
    const user = JSON.parse(localStorage.getItem('user') || 'null');
    return { token, user: token && user && typeof user === 'object' && user.id ? user : null };
  } catch {
    return { token: apiSession().token, user: null };
  }
}

export function AuthProvider({ children }) {
  const [session] = useState(readSession);
  const [user, setUser] = useState(session.user);
  const [token, setToken] = useState(session.token);
  const [verifiedToken, setVerifiedToken] = useState(null);
  const [sessionError, setSessionError] = useState('');
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [access, setAccess] = useState({ key: null, hasEnrollment: false, error: '' });
  const accessRequest = useRef({ value: 0 });
  const accessKey = `${token || ''}:${user?.id || ''}:${user?.role || ''}`;
  const logout = useCallback(() => {
    accessRequest.current.value++;
    clearCartSession();
    clearPurchaseSession();
    localStorage.removeItem('token'); localStorage.removeItem('user'); setApiToken(null);
    setToken(null); setUser(null); setVerifiedToken(null); setSessionError('');
  }, []);
  useEffect(() => {
    const changed = () => {
      clearPurchaseSession();
      invalidateApiSession(); accessRequest.current.value++;
      setToken(null); setUser(null); setVerifiedToken(null);
      window.location.reload();
    };
    const storage = event => { if (event.key === 'token' || event.key === null) requireCurrentSession(); };
    const focus = () => requireCurrentSession();
    window.addEventListener('auth:session-changed', changed);
    window.addEventListener('storage', storage); window.addEventListener('focus', focus);
    return () => { window.removeEventListener('auth:session-changed', changed); window.removeEventListener('storage', storage); window.removeEventListener('focus', focus); };
  }, []);
  const refreshLearningAccess = useCallback(async () => {
    if (!token || verifiedToken !== token || user?.role !== 'student') return false;
    const request = ++accessRequest.current.value;
    try {
      const { data } = await authService.getLearningAccess();
      if (request === accessRequest.current.value) setAccess({ key: accessKey, hasEnrollment: data.hasEnrollment === true,
        hasSelfPaced: data.hasSelfPaced === true, hasLiveLearning: data.hasLiveLearning === true,
        canPayTuition: data.canPayTuition === true || data.hasLiveLearning === true, error: '' });
      return data.hasEnrollment === true;
    } catch {
      if (request === accessRequest.current.value) setAccess({ key: accessKey, hasEnrollment: false, error: 'Không thể kiểm tra đăng ký khóa học. Vui lòng thử lại.' });
      return false;
    }
  }, [token, verifiedToken, user?.role, accessKey]);
  useEffect(() => {
    let active = true;
    const requests = accessRequest.current;
    Promise.resolve().then(() => { if (active) refreshLearningAccess(); });
    window.addEventListener('focus', refreshLearningAccess);
    const timer = token && user?.role === 'student' ? setInterval(refreshLearningAccess, 30000) : null;
    return () => { active = false; requests.value++; clearInterval(timer); window.removeEventListener('focus', refreshLearningAccess); };
  }, [refreshLearningAccess, token, user?.role]);
  const loading = !!token && verifiedToken !== token;
  useEffect(() => {
    if (!token) return;
    let active = true;
    authService.getProfile().then(({ data }) => {
      if (active) { localStorage.setItem('user', JSON.stringify(data)); setUser(data); setVerifiedToken(token); setSessionError(''); }
    }).catch(error => {
      if (!active || error.code === 'ERR_CANCELED') return;
      if ([401, 403, 404].includes(error.response?.status)) logout();
      else setSessionError('Không thể xác minh tài khoản. Vui lòng thử lại.');
    });
    return () => { active = false; };
  }, [token, profileAttempt, logout]);
  const updateProfile = data => setUser(current => {
    const updated = { ...current, ...data };
    localStorage.setItem('user', JSON.stringify(updated)); return updated;
  });

  const login = async (email, password) => {
    const res = await authService.login({ email, password });
    const { token: newToken, user: userData } = res.data;
    const guestCart = prepareCartLogin();
    clearPurchaseSession();
    localStorage.setItem('token', newToken);
    localStorage.setItem('user', JSON.stringify(userData));
    setApiToken(newToken); completeCartLogin(guestCart); setVerifiedToken(newToken); setSessionError('');
    setToken(newToken);
    setUser(userData);
    return userData;
  };

  const register = async (data) => {
    const res = await authService.register(data);
    return res.data;
  };

  const isAdmin = user?.role === 'admin';
  const isTeacher = user?.role === 'teacher';
  const isStudent = user?.role === 'student';

  return (
    <AuthContext.Provider value={{
      user, token, loading, sessionError,
      retrySession: () => { setSessionError(''); setProfileAttempt(value => value + 1); },
      login, register, logout, updateProfile,
      isAdmin, isTeacher, isStudent,
      hasEnrollment: !!token && access.key === accessKey && access.hasEnrollment,
      hasSelfPaced: !!token && access.key === accessKey && access.hasSelfPaced === true,
      hasLiveLearning: !!token && access.key === accessKey && access.hasLiveLearning === true,
      canPayTuition: !!token && access.key === accessKey && access.canPayTuition === true,
      accessLoading: !!token && isStudent && access.key !== accessKey,
      accessError: access.key === accessKey ? access.error : '',
      refreshLearningAccess,
      isAuthenticated: !!token && verifiedToken === token,
    }}>
      <Fragment key={user?.id || 'anonymous'}>{children}</Fragment>
    </AuthContext.Provider>
  );
}
