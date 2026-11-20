import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../context.js';
import { Button, Input } from '../../../components/ui/index.jsx';
import AuthLayout from '../../../components/layout/AuthLayout.jsx';
import SEO from '../../../components/SEO.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState('');

  const { register, handleSubmit, formState: { errors } } = useForm();

  const onSubmit = async (data) => {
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
      else if (user.role === 'teacher') navigate('/teacher/classes');
      else navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Đăng nhập thất bại!');
      if (err.response?.data?.code === 'EMAIL_NOT_VERIFIED') setVerifyEmail(data.email);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Đăng nhập" description="Tiếp tục hành trình âm nhạc của bạn.">
      <SEO title="Đăng nhập | DAT music center" />
        <div className="space-y-5">
          {location.state?.message && <p role="status" className="mb-4 text-sm text-green-700">{location.state.message}</p>}
          {verifyEmail && <Link className="mb-4 block text-sm text-blue-600" to="/verify-email" state={{ email: verifyEmail, from }}>Gửi lại email xác thực →</Link>}
          {error && (
            <div className="mb-4 px-3 py-2 rounded-lg bg-red-50 text-red-600 text-sm">
              {error}
            </div>
          )}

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

            <Input
              label="Mật khẩu"
              type="password"
              placeholder="••••••••"
              error={errors.password?.message}
              {...register('password', {
                required: 'Vui lòng nhập mật khẩu',
              })}
            />

            <Button type="submit" className="w-full" loading={loading}>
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
