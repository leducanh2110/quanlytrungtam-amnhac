import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useAuth } from '../contexts/AuthContext';
import { Button, Input, Card } from '../components/ui';
import { authService } from '../services';
import { UserCircle } from 'lucide-react';

export default function Profile() {
  const { user } = useAuth();
  const [pwLoading, setPwLoading] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: '', text: '' });
  const { register, handleSubmit, reset, formState: { errors } } = useForm();

  const onChangePassword = async (data) => {
    setPwMsg({ type: '', text: '' });
    setPwLoading(true);
    try {
      await authService.changePassword({ currentPassword: data.currentPassword, newPassword: data.newPassword });
      setPwMsg({ type: 'success', text: 'Đổi mật khẩu thành công!' });
      reset();
    } catch (err) {
      setPwMsg({ type: 'error', text: err.response?.data?.message || 'Lỗi đổi mật khẩu!' });
    } finally {
      setPwLoading(false);
    }
  };

  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Hồ sơ cá nhân</h1>
      </div>

      {/* Info */}
      <Card className="p-6 mb-6">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center text-2xl font-bold">
            {user?.name?.charAt(0)?.toUpperCase()}
          </div>
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{user?.name}</h2>
            <p className="text-sm text-gray-500">{user?.email}</p>
            <p className="text-xs text-gray-400 capitalize mt-0.5">{user?.role}</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div><span className="text-gray-400">Tên:</span> <span className="text-gray-700 ml-2">{user?.name}</span></div>
          <div><span className="text-gray-400">Email:</span> <span className="text-gray-700 ml-2">{user?.email}</span></div>
          <div><span className="text-gray-400">Vai trò:</span> <span className="text-gray-700 ml-2 capitalize">{user?.role}</span></div>
        </div>
      </Card>

      {/* Change Password */}
      <Card className="p-6">
        <h3 className="font-semibold text-gray-900 mb-4">Đổi mật khẩu</h3>
        {pwMsg.text && (
          <div className={`mb-4 px-3 py-2 rounded-lg text-sm ${pwMsg.type === 'success' ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
            {pwMsg.text}
          </div>
        )}
        <form onSubmit={handleSubmit(onChangePassword)} className="space-y-4">
          <Input label="Mật khẩu hiện tại" type="password" error={errors.currentPassword?.message}
            {...register('currentPassword', { required: 'Vui lòng nhập mật khẩu hiện tại' })} />
          <Input label="Mật khẩu mới" type="password" error={errors.newPassword?.message}
            {...register('newPassword', { required: 'Vui lòng nhập mật khẩu mới', minLength: { value: 6, message: 'Ít nhất 6 ký tự' } })} />
          <Button type="submit" loading={pwLoading}>Đổi mật khẩu</Button>
        </form>
      </Card>
    </div>
  );
}
