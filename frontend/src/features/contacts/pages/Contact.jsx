import { useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { Mail, MessagesSquare, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../auth/context.js';
import { Button, Card, Input } from '../../../components/ui/index.jsx';
import SEO from '../../../components/SEO.jsx';

export default function Contact() {
  const { user } = useAuth();
  const [form, setForm] = useState({ name: user?.name || '', email: user?.email || '', subject: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const change = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const send = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try { const { data } = await axios.post('/api/contacts', form); setSuccess(data.message); }
    catch (err) { setError(err.response?.data?.message || 'Không thể gửi yêu cầu. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  return <div className="page-shell space-y-8">
    <SEO title="Gửi yêu cầu liên hệ | DAT Music Center" path="/contact/request" />
    <div><p className="eyebrow">Kết nối với trung tâm</p><h1 className="page-heading">Bạn cần hỗ trợ điều gì?</h1><p className="page-intro">Gửi câu hỏi về khóa học, thanh toán hoặc tài khoản. Bạn không cần đăng nhập để liên hệ với chúng tôi.</p></div>
    <div className="grid lg:grid-cols-[1fr_1.4fr] gap-8 items-start">
      <div className="space-y-5">{[[MessagesSquare, 'Tư vấn học guitar', 'Chia sẻ mục tiêu, trình độ và lịch rảnh để được tư vấn cách học phù hợp.'], [ShieldCheck, 'Hỗ trợ thanh toán', 'Nếu cần kiểm tra giao dịch, hãy ghi mã đơn hoặc nội dung chuyển khoản trong tin nhắn.'], [Mail, 'Tài khoản & tài liệu', 'Chưa nhận được email, cần kích hoạt khóa học hoặc hỗ trợ tải tài liệu? Gửi thông tin tại đây.']].map(item => { const [Icon, title, text] = item; return <div key={title} className="pb-6 border-b border-border flex gap-4"><Icon className="w-6 h-6 text-blue-600 shrink-0 mt-1" /><div><h2 className="font-semibold">{title}</h2><p className="text-sm text-slate-500 mt-2">{text}</p></div></div>; })}<p className="text-sm text-slate-500">Đã có mã tham gia? <Link className="font-medium text-blue-600" to="/activate">Kích hoạt khóa học</Link></p></div>
      <Card className="p-6 sm:p-8">{success ? <div role="status" className="space-y-4"><CheckCircle2 className="w-10 h-10 text-green-600" /><h2 className="text-xl font-medium">Đã tiếp nhận liên hệ</h2><p className="text-slate-600">{success}</p><p className="text-sm text-slate-500">Email liên hệ: {form.email}</p><Button variant="secondary" onClick={() => { setSuccess(''); setForm(current => ({ ...current, subject: '', message: '' })); }}>Gửi yêu cầu khác</Button></div> : <form className="space-y-5" onSubmit={send}>
        <h2 className="text-xl font-medium">Gửi lời nhắn</h2>
        <Input label="Họ và tên" name="name" maxLength={100} value={form.name} onChange={e => change('name', e.target.value)} autoComplete="name" />
        <Input label="Email để nhận phản hồi *" name="email" required type="email" maxLength={254} value={form.email} onChange={e => change('email', e.target.value)} autoComplete="email" />
        <Input label="Chủ đề *" name="subject" required minLength={3} maxLength={200} value={form.subject} onChange={e => change('subject', e.target.value)} />
        <label className="block text-sm font-medium">Nội dung *<textarea name="message" className="block w-full mt-2 rounded-xl border border-slate-300 p-3 focus:ring-2 focus:ring-blue-100 focus:outline-none" rows={6} required minLength={10} maxLength={4000} value={form.message} onChange={e => change('message', e.target.value)} placeholder="Mô tả điều bạn cần hỗ trợ (ít nhất 10 ký tự)..." /></label>
        <p className="text-sm text-slate-500">Không gửi mật khẩu, OTP hoặc thông tin thẻ ngân hàng trong lời nhắn.</p>
        {error && <p role="alert" className="text-red-600">{error}</p>}<Button type="submit" loading={busy}>Gửi liên hệ</Button>
      </form>}</Card>
    </div>
  </div>;
}
