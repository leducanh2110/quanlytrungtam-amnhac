import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useState } from 'react';
import api from '../../../lib/http.js';
import useRemoteData from '../../../hooks/useRemoteData.js';
import { Button, Card, Select } from '../../../components/ui/index.jsx';

export default function ManageContacts() {
  const [status, setStatus] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const fetchContacts = useCallback(config => api.get('/contacts', { ...config, params: status ? { status } : {} }), [status]);
  const result = useRemoteData(`${status}:${retry}`, fetchContacts);
  const update = async (id, value) => {
    setBusy(id); setError('');
    try { await api.patch(`/contacts/${id}`, { status: value }); setRetry(current => current + 1); }
    catch (err) { setError(err.response?.data?.message || 'Không thể cập nhật yêu cầu.'); }
    finally { setBusy(''); }
  };
  return <div className="space-y-6"><PageHeader title={<>Yêu cầu liên hệ</>} eyebrow={<>Hộp thư trung tâm</>} description={<>100 yêu cầu gần nhất theo bộ lọc. Phản hồi qua email của khách, sau đó cập nhật trạng thái xử lý.</>} />
    <Select label="Lọc theo trạng thái" containerClassName="max-w-sm" value={status} onChange={e => setStatus(e.target.value)} options={[{ value: '', label: 'Tất cả' }, { value: 'new', label: 'Mới gửi' }, { value: 'processing', label: 'Đang xử lý' }, { value: 'closed', label: 'Đã hoàn tất' }]} />
    {(error || result.error) && <div role="alert" className="text-red-600"><p>{error || result.error}</p><Button variant="secondary" onClick={() => setRetry(value => value + 1)}>Thử lại</Button></div>}
    {result.loading ? <p role="status">Đang tải...</p> : !result.data?.length ? <Card className="p-8 text-slate-500">Chưa có yêu cầu liên hệ phù hợp.</Card> : result.data.map(contact => <Card key={contact._id} className="p-6 space-y-4"><div className="flex flex-wrap justify-between gap-3"><div><h2 className="text-lg font-semibold">{contact.subject}</h2><p className="text-sm text-slate-500 mt-1">{contact.name || 'Khách'} · {contact.email}</p><p className="text-xs text-slate-500 mt-1">{new Date(contact.createdAt).toLocaleString('vi-VN')}</p></div><Select label="Trạng thái xử lý" value={contact.status} disabled={busy === contact._id} onChange={e => update(contact._id, e.target.value)} options={[{ value: 'new', label: 'Mới gửi' }, { value: 'processing', label: 'Đang xử lý' }, { value: 'closed', label: 'Đã hoàn tất' }]} /></div><p className="whitespace-pre-wrap break-words text-slate-700">{contact.message}</p><a className="inline-block text-blue-600 font-medium" href={`mailto:${encodeURIComponent(contact.email)}?subject=${encodeURIComponent(`Re: ${contact.subject}`)}`}>Soạn phản hồi qua email</a></Card>)}
  </div>;
}
