import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { KeyRound, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../auth/context.js';
import { onlineService } from '../api/online.js';
import { Button, Card, Input } from '../../../components/ui/index.jsx';
import SEO from '../../../components/SEO.jsx';

export default function ActivateCourse() {
  const { isAuthenticated, isCustomer, refreshLearningAccess } = useAuth();
  const location = useLocation();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const activate = async event => {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const { data } = await onlineService.activate(code);
      await refreshLearningAccess(); setResult(data);
    } catch (err) { setError(err.response?.data?.message || 'Không thể kích hoạt khóa học. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  return <div className="page-shell !max-w-3xl space-y-7">
    <SEO title="Kích hoạt khóa học | DAT music center" path="/activate" />
    <div><p className="eyebrow">Bắt đầu học</p><h1 className="page-heading">Kích hoạt khóa học</h1><p className="page-intro">Sau khi thanh toán được xác nhận, mã tham gia được gửi tới email của bạn. Nhập mã bằng đúng tài khoản đã đăng ký khóa học.</p></div>
    <Card className="p-6 sm:p-8 space-y-5">
      {!isAuthenticated ? <><KeyRound className="w-10 h-10 text-blue-600" /><h2 className="text-xl font-semibold">Đăng nhập trước khi kích hoạt</h2><p className="text-slate-500">Mã khóa học gắn với tài khoản mua hàng. Bạn sẽ được quay lại trang này sau khi đăng nhập.</p><Link className="inline-block bg-blue-600 text-white rounded-xl px-5 py-3 font-semibold" to="/login" state={{ from: location.pathname }}>Đăng nhập để kích hoạt</Link></> : !isCustomer ? <p>Vui lòng dùng tài khoản học viên đã đăng ký khóa học để nhập mã.</p> : result ? <div role="status" className="space-y-4"><CheckCircle2 className="w-10 h-10 text-green-600" /><h2 className="text-xl font-semibold">Kích hoạt thành công</h2><p>{result.message}</p><Link className="inline-block bg-blue-600 text-white rounded-xl px-5 py-3 font-semibold" to={result.enrollmentType && result.enrollmentType !== 'online_self_paced' ? '/student/classes' : result.courseId ? `/student/lectures?course=${result.courseId}` : '/student/lectures'}>Đến khóa học của tôi</Link><Button variant="secondary" className="ml-2" onClick={() => { setResult(null); setCode(''); }}>Nhập mã khác</Button></div> : <form className="space-y-5" onSubmit={activate}>
        <KeyRound className="w-9 h-9 text-blue-600" /><Input label="Mã khóa học trong email" name="activationCode" required maxLength={22} pattern="GC[A-F0-9]{20}" autoComplete="off" spellCheck={false} value={code} onChange={e => { setCode(e.target.value.toUpperCase().replace(/\s/g, '')); setError(''); }} placeholder="GC..." />
        <p className="text-sm text-slate-500">Mã bắt đầu bằng GC, gồm 22 ký tự. Kiểm tra cả thư mục Spam nếu chưa thấy email.</p>
        {error && <p role="alert" className="text-red-600">{error}</p>}<Button type="submit" loading={busy} disabled={!/^GC[A-F0-9]{20}$/.test(code)}>Kích hoạt khóa học</Button>
      </form>}
    </Card><p className="text-sm text-slate-500">Cần hỗ trợ với mã hoặc email? <Link className="text-blue-600 font-medium" to="/contact">Liên hệ trung tâm</Link></p>
  </div>;
}
