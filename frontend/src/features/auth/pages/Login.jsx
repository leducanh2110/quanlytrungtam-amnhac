import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../context.js';
import { Button, Input, PasswordInput } from '../../../components/ui/index.jsx';
import AuthLayout from '../../../components/layout/AuthLayout.jsx';
import SEO from '../../../components/SEO.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState('');
  const [blockedUntil, setBlockedUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [attemptsRemaining, setAttemptsRemaining] = useState(null);
  const secondsLeft = Math.max(0, Math.ceil((blockedUntil - now) / 1000));
  useEffect(() => {
    if (!loading) { setConnecting(false); return; }
    const timer = setTimeout(() => setConnecting(true), 2500);
    return () => clearTimeout(timer);
  }, [loading]);
  useEffect(() => {
    if (!blockedUntil) return;
    const timer = setInterval(() => { const current = Date.now(); setNow(current); if (current >= blockedUntil) { clearInterval(timer); setBlockedUntil(0); setError(''); setAttemptsRemaining(null); } }, 1000);
    return () => clearInterval(timer);
  }, [blockedUntil]);

  const { register, handleSubmit, setError: setFieldError, clearErrors, formState: { errors } } = useForm();

  const onSubmit = async (data) => {
    if (loading || Date.now() < blockedUntil) return;
    clearErrors();
    setError('');
    setVerifyEmail('');
    setLoading(true);
    try {
      const user = await login(data.email, data.password);
      if (from && typeof from === 'string') {
        navigate(from);
        return;
      }
      if (user.role === 'admin') navigate('/admin/users');
      else if (user.role === 'teacher') navigate('/teacher/materials');
      else if (user.role === 'guest') navigate('/student/orders');
      else navigate('/dashboard');
    } catch (err) {
      const result = err.response?.data;
      if (result?.code === 'ACCOUNT_NOT_FOUND') setFieldError('email', { type: 'server', message: result.message }, { shouldFocus: true });
      else if (result?.code === 'INVALID_PASSWORD') setFieldError('password', { type: 'server', message: result.message }, { shouldFocus: true });
      else setError(result?.message || (err.response ? 'Máy chủ tạm thời chưa xử lý được yêu cầu. Vui lòng thử lại.' : 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng và thử lại.'));
      if (result?.code === 'EMAIL_NOT_VERIFIED') setVerifyEmail(data.email);
      setAttemptsRemaining(Number.isInteger(result?.attemptsRemaining) ? result.attemptsRemaining : null);
      const retry = Number(result?.retryAfterSeconds || err.response?.headers?.['retry-after']);
      if (Number.isFinite(retry) && retry > 0) { const current = Date.now(); setNow(current); setBlockedUntil(current + retry * 1000); }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Đăng nhập" description="Tiếp tục hành trình âm nhạc của bạn.">
      <SEO title="Đăng nhập | DAT Music Center" />
        <div className="space-y-5">
          {location.state?.message && <p role="status" className="mb-4 text-sm text-green-700">{location.state.message}</p>}
          {verifyEmail && <Link className="mb-4 block text-sm text-blue-600" to="/verify-email" state={{ email: verifyEmail, from }}>Gửi lại email xác thực →</Link>}
          {error && (
            <div role="alert" className="mb-4 px-3 py-2 rounded-lg bg-red-50 text-red-600 text-sm">
              {error}
            </div>
          )}
          {connecting && <p role="status" className="text-sm text-slate-500">Máy chủ đang khởi động, vui lòng chờ trong giây lát...</p>}
          {secondsLeft > 0 ? <p role="status" className="text-sm text-amber-800">Bạn có thể thử đăng nhập lại sau {Math.floor(secondsLeft / 60)} phút {secondsLeft % 60} giây.</p>
            : attemptsRemaining !== null && attemptsRemaining > 0 && <p role="status" className="text-sm text-slate-500">Còn {attemptsRemaining} lần thử trước khi phải chờ 5 phút.</p>}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
              label="Email"
              type="email"
              placeholder="you@example.com"
              error={errors.email?.message}
              {...register('email', {
                required: 'Vui lòng nhập email',
                pattern: { value: /^\S+@\S+$/i, message: 'Email không hợp lệ' },
              })}
            />

            <PasswordInput
              label="Mật khẩu"
              placeholder="••••••••"
              error={errors.password?.message}
              {...register('password', {
                required: 'Vui lòng nhập mật khẩu',
              })}
            />

            <Button type="submit" className="w-full" loading={loading} disabled={secondsLeft > 0}>
              Đăng nhập
            </Button>
          </form>
          <Link to="/forgot-password" className="mt-4 block text-center text-sm text-primary hover:underline">Quên mật khẩu?</Link>
        </div>

        <p className="text-center text-sm text-gray-500 mt-4">
          Chưa có tài khoản?{' '}
          <Link to="/register" className="text-primary font-medium hover:underline">Đăng ký</Link>
        </p>
    </AuthLayout>
  );
}
