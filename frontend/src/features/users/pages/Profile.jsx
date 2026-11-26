import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useAuth } from '../../auth/context.js';
import { Button, Input, Card } from '../../../components/ui/index.jsx';
import { authService } from '../../auth/api/auth.js';
import { useNavigate } from 'react-router-dom';

export default function Profile() {
  const { user, updateProfile, logout } = useAuth();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState('');
  const [message, setMessage] = useState({ error: false, text: '' });
  const info = useForm({ values: { name: user?.name || '', phoneNumber: user?.phoneNumber || '' }, resetOptions: { keepDirtyValues: true } });
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const saveProfile = async data => {
    setSaving(true); setMessage({ error: false, text: '' });
    try { const result = await authService.updateProfile(data); updateProfile(result.data); info.reset({ name: result.data.name, phoneNumber: result.data.phoneNumber }); setMessage({ error: false, text: 'Lưu thông tin thành công.' }); }
    catch (err) { setMessage({ error: true, text: err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Không thể lưu thông tin.' }); }
    finally { setSaving(false); }
  };
  const uploadAvatar = async event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      return setMessage({ error: true, text: 'Chọn ảnh JPG, PNG hoặc WebP tối đa 2MB.' });
    }
    setPreview(URL.createObjectURL(file)); setUploading(true); setMessage({ error: false, text: '' });
    try { const data = new FormData(); data.append('avatar', file); const result = await authService.uploadAvatar(data); updateProfile(result.data.user); setMessage({ error: false, text: 'Đã cập nhật ảnh đại diện.' }); }
    catch (err) { setMessage({ error: true, text: err.response?.data?.message || 'Không thể tải ảnh đại diện.' }); }
    finally { setUploading(false); setPreview(''); }
  };
  const [pwLoading, setPwLoading] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: '', text: '' });
  const { register, handleSubmit, reset, formState: { errors } } = useForm();

  const onChangePassword = async (data) => {
    setPwMsg({ type: '', text: '' });
    setPwLoading(true);
    try {
      await authService.changePassword({ currentPassword: data.currentPassword, newPassword: data.newPassword });
      logout(); navigate('/login', { state: { message: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' } });
      setPwMsg({ type: 'success', text: 'Đổi mật khẩu thành công!' });
      reset();
    } catch (err) {
      setPwMsg({ type: 'error', text: err.response?.data?.message || 'Lỗi đổi mật khẩu!' });
    } finally {
      setPwLoading(false);
    }
  };

  return (
    <div>
      <PageHeader title={<>Hồ sơ cá nhân</>} />

      <div className="grid xl:grid-cols-[1.2fr_1fr] gap-6 items-start">
      {/* Info */}
      <Card className="p-5 sm:p-6">
        <div className="flex items-center gap-4 mb-6 min-w-0">
          <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center text-2xl font-bold">
            {preview || user?.avatar ? <img src={preview || user.avatar} alt="Ảnh đại diện" className="w-16 h-16 rounded-full object-cover" /> : user?.name?.charAt(0)?.toUpperCase()}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-gray-900 break-words">{user?.name}</h2>
            <p className="text-sm text-gray-500 break-all">{user?.email}</p>
            <p className="text-xs text-gray-400 mt-0.5">{{ guest: 'Khách', student: 'Học viên', teacher: 'Giảng viên', admin: 'Admin' }[user?.role] || ''}</p>
          </div>
        </div>
        <label className={`inline-block mb-6 rounded-md border border-border px-3 py-2 text-xs text-primary cursor-pointer focus-within:outline-2 focus-within:outline-primary ${uploading ? 'opacity-50' : ''}`}>
          {uploading ? 'Đang tải ảnh...' : 'Đổi ảnh đại diện'}<input className="sr-only" aria-label="Đổi ảnh đại diện" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={uploadAvatar} />
        </label>
        {message.text && <p role={message.error ? 'alert' : 'status'} className={`mb-4 text-sm ${message.error ? 'text-red-600' : 'text-green-700'}`}>{message.text}</p>}
        <form onSubmit={info.handleSubmit(saveProfile)} className="space-y-4">
          <h3 className="font-semibold">Thông tin cá nhân</h3>
          <Input label="Tên" error={info.formState.errors.name?.message} maxLength={50} {...info.register('name', { required: 'Vui lòng nhập tên.', validate: value => value.trim().length >= 2 || 'Tên phải có ít nhất 2 ký tự.' })} />
          <Input label="Số điện thoại" type="tel" error={info.formState.errors.phoneNumber?.message} {...info.register('phoneNumber', { validate: value => !value || /^(0|\+84)[0-9]{9,10}$/.test(value.trim()) || 'Số điện thoại không hợp lệ.' })} />
          <div className="grid sm:grid-cols-2 gap-4"><Input label="Email" readOnly value={user?.email || ''} className="bg-gray-100 text-gray-500" /><Input label="Vai trò" readOnly value={{ guest: 'Khách', student: 'Học viên', teacher: 'Giảng viên', admin: 'Admin' }[user?.role] || ''} className="bg-gray-100 text-gray-500" /></div>
          <Button type="submit" loading={saving} disabled={uploading}>Lưu thay đổi</Button>
        </form>
      </Card>

      {/* Change Password */}
      <Card className="p-5 sm:p-6">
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
    </div>
  );
}
