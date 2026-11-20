import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../context.js';
import { Button, Input } from '../../../components/ui/index.jsx';
import AuthLayout from '../../../components/layout/AuthLayout.jsx';
import SEO from '../../../components/SEO.jsx';

export default function Register() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { register, handleSubmit, watch, formState: { errors } } = useForm();
  const password = watch('password');

  const onSubmit = async (data) => {
    setError('');
    setLoading(true);
    try {
      const result = await registerUser({ name: data.name, email: data.email, password: data.password });
      navigate('/verify-email', {
        state: {
          message: result.message,
          email: data.email,
          ...(from && typeof from === 'string' ? { from } : {}),
        },
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Đăng ký thất bại!');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Tạo tài khoản" description="Bắt đầu với một tài khoản dành riêng cho bạn.">
      <SEO title="Đăng ký | DAT music center" />
        <div className="space-y-5">
          {error && (
            <div className="mb-4 px-3 py-2 rounded-lg bg-red-50 text-red-600 text-sm">{error}</div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
              label="Họ và tên"
              placeholder="Nguyễn Văn A"
              error={errors.name?.message}
              {...register('name', {
                required: 'Vui lòng nhập tên',
                minLength: { value: 2, message: 'Tên phải ít nhất 2 ký tự' },
              })}
            />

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
              placeholder="Ít nhất 6 ký tự"
              error={errors.password?.message}
              {...register('password', {
                required: 'Vui lòng nhập mật khẩu',
                minLength: { value: 6, message: 'Mật khẩu ít nhất 6 ký tự' },
              })}
            />

            <Input
              label="Xác nhận mật khẩu"
              type="password"
              placeholder="Nhập lại mật khẩu"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword', {
                required: 'Vui lòng xác nhận mật khẩu',
                validate: (value) => value === password || 'Mật khẩu không khớp',
              })}
            />

            <Button type="submit" className="w-full" loading={loading}>
              Đăng ký
            </Button>
          </form>
        </div>

        <p className="text-center text-sm text-gray-500 mt-4">
          Đã có tài khoản?{' '}
          <Link to="/login" className="text-primary font-medium hover:underline">Đăng nhập</Link>
        </p>
        <p className="mt-3 text-center text-sm"><Link to="/verify-email" className="text-primary hover:underline">Chưa nhận được email xác thực?</Link></p>
    </AuthLayout>
  );
}
