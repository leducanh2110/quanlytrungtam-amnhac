import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { authService } from '../api/auth.js';
import { Button, Input } from '../../../components/ui/index.jsx';
import SEO from '../../../components/SEO.jsx';
import AuthLayout from '../../../components/layout/AuthLayout.jsx';

export default function AccountRecovery() {
  const location = useLocation();
  const verify = location.pathname === '/verify-email';
  const reset = location.pathname === '/reset-password';
  const [token, setToken] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token') || '');
  const [email, setEmail] = useState(location.state?.email || '');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(location.state?.message || '');
  useEffect(() => {
    if (location.hash) {
      setToken(new URLSearchParams(location.hash.slice(1)).get('token') || '');
      setDone(false); setError('');
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, [location.hash]);
  const title = verify ? 'Xác thực email' : reset ? 'Đặt lại mật khẩu' : 'Quên mật khẩu';
  const submit = async event => {
    event.preventDefault(); setError(''); setMessage('');
    if (reset && password !== confirmation) return setError('Mật khẩu xác nhận không khớp.');
    setBusy(true);
    try {
      const response = reset ? await authService.resetPassword({ token, password })
        : verify && token ? await authService.verifyEmail({ token })
          : verify ? await authService.resendVerification({ email }) : await authService.forgotPassword({ email });
      setMessage(response.data.message);
      if (reset || (verify && token)) { setDone(true); setPassword(''); setConfirmation(''); }
    } catch (err) { setError(err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Không thể thực hiện. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  return <AuthLayout title={title}>
    <SEO title={`${title} | DAT music center`} />
    <div className="space-y-5">
      <p className="text-sm text-gray-500">{verify ? 'Xác nhận email để sử dụng tài khoản đã đăng ký. Kiểm tra cả mục Spam nếu chưa thấy thư.' : reset ? 'Nhập mật khẩu mới có ít nhất 6 ký tự, bao gồm chữ và số.' : 'Nhập email tài khoản để nhận liên kết đặt lại mật khẩu, có hiệu lực 30 phút.'}</p>
      {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{message}</p>}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {!done && (reset && !token ? <p role="alert" className="text-amber-700">Thiếu liên kết đặt lại mật khẩu. Hãy yêu cầu gửi email mới.</p> : <form onSubmit={submit} className="space-y-4">
        {reset ? <>
          <Input label="Mật khẩu mới" aria-label="Mật khẩu mới" type="password" required minLength={6} maxLength={128} pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,128}" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
          <Input label="Xác nhận mật khẩu" aria-label="Xác nhận mật khẩu" type="password" required autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} />
        </> : verify && token ? <p className="text-sm">Nhấn nút bên dưới để xác nhận địa chỉ email của bạn.</p> :
          <Input label="Email tài khoản" aria-label="Email tài khoản" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />}
        <Button type="submit" className="w-full" loading={busy}>{reset ? 'Lưu mật khẩu mới' : verify && token ? 'Xác thực email' : verify ? 'Gửi lại email xác thực' : 'Gửi liên kết đặt lại mật khẩu'}</Button>
      </form>)}
      <div className="flex flex-wrap gap-4 text-sm text-blue-600">
        <Link to="/login" state={location.state?.from ? { from: location.state.from } : undefined}>Đăng nhập</Link>
        {verify && token && !done && <Link to="/verify-email" reloadDocument>Gửi lại email xác thực</Link>}
        {reset && !done && <Link to="/forgot-password">Yêu cầu liên kết mới</Link>}
      </div>
    </div>
  </AuthLayout>;
}
