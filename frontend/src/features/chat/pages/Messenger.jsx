import PageHeader from '../../../components/layout/PageHeader.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Send, CheckCheck, RefreshCw, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/context.js';
import { Button, Input } from '../../../components/ui/index.jsx';
import SEO from '../../../components/SEO.jsx';
import { chatClient, createChatGuest, readChatGuest, subscribeChat } from '../api/chat.js';

const groups = [{ id: 'teachers', label: 'Giảng viên' }, { id: 'students', label: 'Học viên' }, { id: 'guests', label: 'Khách' }];
const time = value => value ? new Date(value).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '';
const merge = (current, incoming) => [...new Map([...current, ...incoming].map(item => [item._id, item])).values()].sort((a, b) => a._id.localeCompare(b._id));

export default function Messenger({ publicPage = false, embedded = false }) {
  const { token, isAdmin } = useAuth();
  const [guest, setGuest] = useState(readChatGuest);
  const identity = token || guest?.token || '';
  // Remount only when the identity changes, so account switches never display the
  // previous person's messages, even while a network request is still pending.
  return <MessengerSession key={identity} token={token} guest={guest} setGuest={setGuest} admin={isAdmin} publicPage={publicPage} embedded={embedded} />;
}

function MessengerSession({ token, guest, setGuest, admin, publicPage, embedded }) {
  const api = useMemo(() => chatClient(token, guest?.token), [token, guest?.token]);
  const [group, setGroup] = useState('guests');
  const [inbox, setInbox] = useState({ counts: [], threads: [] });
  const [session, setSession] = useState(null);
  const [selected, setSelected] = useState(null);
  const [conversation, setConversation] = useState({ id: null, messages: [], hasMore: false, otherReadId: null });
  const [text, setText] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [connection, setConnection] = useState('reconnecting');
  const [name, setName] = useState(guest?.name || '');
  const [email, setEmail] = useState(guest?.email || '');
  const viewport = useRef(null);
  const nearBottom = useRef(true);
  const loadedId = useRef(null);
  const lastRead = useRef({});
  const pendingSend = useRef(null);
  const id = admin ? selected?._id : session?._id;
  const messageCount = conversation.id === id ? conversation.messages.length : 0;
  const view = useRef({ group, id });
  useEffect(() => { view.current = { group, id }; }, [group, id]);

  const start = useCallback(async data => {
    const result = await api.session(data);
    setSession(result.data); setReady(true);
  }, [api]);
  useEffect(() => {
    if (admin || (!token && !guest)) return;
    let active = true;
    api.session(token ? {} : { name: guest.name, email: guest.email }).then(({ data }) => {
      if (active) { setSession(data); setReady(true); setLoadError(''); }
    }).catch(err => { if (active) setLoadError(err.response?.data?.message || 'Không thể mở cuộc trò chuyện.'); });
    return () => { active = false; };
  }, [api, token, guest, admin]);

  const refresh = useCallback(async (config = {}) => {
    if (admin) {
      const { data } = await api.inbox(group, config);
      if (config.signal?.aborted || view.current.group !== group) return;
      setInbox({ ...data, group }); setReady(true);
    }
    if (!id) return;
    const { data } = await api.messages(id, undefined, config);
    if (config.signal?.aborted || view.current.id !== id) return;
    setConversation(current => ({ id, messages: current.id === id ? merge(current.messages, data.messages) : data.messages,
      hasMore: current.id === id && current.messages.length > data.messages.length ? current.hasMore : data.hasMore,
      otherReadId: data.otherReadId }));
    if (loadedId.current !== id) { loadedId.current = id; nearBottom.current = true; }
    const last = data.messages.at(-1)?._id;
    if (last && lastRead.current[id] !== last && !document.hidden && document.hasFocus() && nearBottom.current) {
      await api.read(id, last); lastRead.current[id] = last;
    }
  }, [admin, api, group, id]);

  useEffect(() => {
    if (!admin && !session) return;
    let active = true, running = false, repeat = false;
    let debounce, request;
    const reload = async () => {
      if (!active || document.hidden) return;
      if (running) { repeat = true; return; }
      running = true;
      request = new AbortController();
      try { await refresh({ signal: request.signal, timeout: 15000 }); if (active && !request.signal.aborted) setLoadError(''); }
      catch (err) { if (active && !request.signal.aborted) setLoadError(err.response?.data?.message || 'Chưa thể cập nhật tin nhắn. Vui lòng thử lại.'); }
      finally {
        running = false;
        if (active && repeat) { repeat = false; debounce = setTimeout(reload, 150); }
      }
    };
    reload();
    const update = () => { clearTimeout(debounce); if (document.hidden) request?.abort(); else debounce = setTimeout(reload, 100); };
    const disconnect = subscribeChat(token, guest?.token, update, status => { if (active) setConnection(status); });
    const timer = setInterval(reload, 15000);
    window.addEventListener('focus', update); window.addEventListener('chat:visible', update); document.addEventListener('visibilitychange', update);
    return () => { active = false; request?.abort(); clearTimeout(debounce); clearInterval(timer); disconnect(); window.removeEventListener('focus', update); window.removeEventListener('chat:visible', update); document.removeEventListener('visibilitychange', update); };
  }, [admin, session, refresh, token, guest?.token]);

  useEffect(() => {
    if (nearBottom.current && viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [id, messageCount]);

  const send = async event => {
    event.preventDefault(); const value = text.trim();
    if (!value || !id || busy) return;
    setBusy(true); setError('');
    if (editingId) {
      try {
        const { data } = await api.edit(id, editingId, value);
        setConversation(current => ({ ...current, messages: current.messages.map(item => item._id === data._id ? data : item) }));
        setText(''); setEditingId(null);
      } catch (err) { setError(err.response?.data?.message || 'Không sửa được tin nhắn.'); }
      finally { setBusy(false); }
      return;
    }
    if (!pendingSend.current || pendingSend.current.text !== value || pendingSend.current.id !== id) {
      pendingSend.current = { text: value, id, clientId: crypto.randomUUID() };
    }
    try {
      const { data } = await api.send(id, value, pendingSend.current.clientId);
      nearBottom.current = true;
      setConversation(current => ({ ...current, id, messages: merge(current.id === id ? current.messages : [], [data]) }));
      setText(''); pendingSend.current = null;
      await refresh().catch(() => setLoadError('Tin nhắn đã gửi. Chưa thể cập nhật hộp thư, hệ thống sẽ thử lại.'));
    } catch (err) { setError(err.response?.data?.message || 'Chưa gửi được tin nhắn. Nội dung vẫn được giữ; bạn có thể thử lại.'); }
    finally { setBusy(false); }
  };
  const recall = async message => {
    if (!window.confirm('Thu hồi tin nhắn này?')) return;
    setBusy(true); setError('');
    try { const { data } = await api.recall(id, message._id); setConversation(current => ({ ...current, messages: current.messages.map(item => item._id === data._id ? data : item) })); }
    catch (err) { setError(err.response?.data?.message || 'Không thu hồi được tin nhắn.'); }
    finally { setBusy(false); }
  };
  const deleteConversation = async () => {
    if (!id || !window.confirm('Xóa toàn bộ đoạn chat này? Tin nhắn sẽ bị xóa vĩnh viễn.')) return;
    setBusy(true); setError('');
    try {
      await api.deleteConversation(id);
      setConversation({ id: null, messages: [], hasMore: false, otherReadId: null }); loadedId.current = null;
      if (admin) { setSelected(null); const { data } = await api.inbox(group); setInbox({ ...data, group }); }
      else { const { data } = await api.session(token ? {} : { name: guest?.name, email: guest?.email }); setSession(data); }
    } catch (err) { setError(err.response?.data?.message || 'Không xóa được đoạn chat.'); }
    finally { setBusy(false); }
  };
  const older = async () => {
    setOlderBusy(true);
    const height = viewport.current?.scrollHeight || 0;
    try {
      const { data } = await api.messages(id, conversation.messages[0]._id);
      if (view.current.id !== id) return;
      nearBottom.current = false;
      setConversation(current => current.id === id ? ({ ...current, messages: merge(current.messages, data.messages), hasMore: data.hasMore }) : current);
      requestAnimationFrame(() => { if (view.current.id === id && viewport.current) viewport.current.scrollTop += viewport.current.scrollHeight - height; });
    } catch { if (view.current.id === id) setError('Không thể tải tin nhắn trước.'); }
    finally { setOlderBusy(false); }
  };
  const onboard = async event => {
    event.preventDefault();
    if (name.trim().length < 2) { setError('Vui lòng nhập tên có ít nhất 2 ký tự.'); return; }
    setBusy(true); setError('');
    try { setGuest(createChatGuest(name, email)); }
    catch { setError('Trình duyệt không cho lưu phiên chat. Hãy cho phép lưu trữ hoặc đăng nhập để nhắn tin.'); }
    finally { setBusy(false); }
  };
  const shown = conversation.id === id ? conversation.messages : [];

  return <div className={embedded ? 'flex h-full min-h-0 flex-col' : `${publicPage ? 'page-shell' : ''} space-y-5`}>
    {!embedded && <><SEO title={`${admin ? 'Hộp thư admin' : 'Nhắn tin với admin'} | DAT Music Center`} />
    <PageHeader title={<>{admin ? 'Hộp thư admin' : 'Nhắn tin với admin'}</>} eyebrow={<>DAT Music Center · Trò chuyện</>} description={<>{admin ? 'Quản lý hội thoại của giảng viên, học viên và khách trong cùng một hộp thư.' : 'Gửi lời nhắn trực tiếp cho trung tâm, kể cả khi bạn chưa đăng ký khóa học.'}</>} /></>}
    {!token && !guest ? <div className={embedded ? 'min-h-0 flex-1 overflow-y-auto p-5' : 'max-w-lg bg-white border border-slate-200 rounded-lg p-6 sm:p-8'}>{!embedded && <MessageCircle className="text-blue-600 w-10 h-10 mb-4" />}<h2 className="text-xl font-semibold">Bắt đầu trò chuyện</h2><p className="text-sm text-slate-500 mt-2 mb-6">Không cần tài khoản. Lịch sử chat của khách được giữ trên trình duyệt này.</p><form className="space-y-4" onSubmit={onboard}><Input label="Tên của bạn" required minLength={2} maxLength={100} value={name} onChange={e => setName(e.target.value)} /><Input label="Email (không bắt buộc)" type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />{error && <p role="alert" className="text-red-600 text-sm">{error}</p>}<Button type="submit" loading={busy}>Nhắn tin ngay</Button><Link to="/login" state={{ from: '/contact' }} className="block text-sm text-blue-600">Đã có tài khoản? Đăng nhập để giữ lịch sử theo tài khoản</Link></form></div> : <div className={`bg-white overflow-hidden grid ${admin ? 'md:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)]' : 'grid-cols-1'} ${embedded ? 'min-h-0 flex-1' : 'border border-slate-200 rounded-lg h-[calc(100dvh-var(--chat-offset,280px))] min-h-[340px] sm:h-[min(70dvh,800px)] sm:min-h-[460px]'}`}>
      {admin && <aside className={`min-h-0 flex flex-col border-r border-slate-200 ${selected ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-3 grid grid-cols-3 gap-1 border-b border-slate-100" role="group" aria-label="Nhóm tin nhắn">{groups.map(item => {
          const count = inbox.counts.find(c => c._id === item.id);
          return <button key={item.id} type="button" aria-label={`Nhóm ${item.label}`} disabled={busy} aria-pressed={group === item.id} onClick={() => { setGroup(item.id); setSelected(null); setText(''); setError(''); }} className={`px-1 py-2 text-[11px] xl:text-xs whitespace-nowrap rounded-md font-medium ${group === item.id ? 'text-blue-700 bg-blue-50' : 'text-slate-600 hover:bg-slate-50'}`}>{item.label}<span className="block text-xs mt-1">{count?.total || 0}{count?.unread ? ` · ${count.unread} mới` : ''}</span></button>;
        })}</div>
        <div className="flex-1 overflow-y-auto p-2">{!ready || inbox.group !== group ? <p className="text-sm text-slate-500 p-4">Đang tải hộp thư...</p> : !inbox.threads.length ? <p className="text-sm text-slate-500 p-4">Chưa có tin nhắn trong nhóm này.</p> : inbox.threads.map(item => <button key={item._id} type="button" aria-label={`Mở hội thoại với ${item.name || 'Khách'}`} disabled={busy} onClick={() => { setSelected(item); setText(''); setError(''); nearBottom.current = true; }} className={`block w-full text-left p-3 rounded-md mb-1 ${selected?._id === item._id ? 'bg-blue-50' : 'hover:bg-slate-50'}`}><div className="flex justify-between items-center gap-2"><span className={`truncate ${item.unreadCount ? 'font-bold' : 'font-medium'}`}>{item.name || 'Khách'}</span><span className="text-xs text-slate-400">{time(item.lastMessage?.sentAt)}</span></div><p className="truncate text-xs text-slate-500 mt-1">{item.email || groups.find(g => g.id === item.group)?.label}</p><div className="flex gap-2 mt-2 items-center"><p className="text-sm text-slate-500 truncate flex-1">{item.lastMessage?.authorType === 'admin' ? 'Bạn: ' : ''}{item.lastMessage?.text}</p>{item.unreadCount > 0 && <span className="rounded-full bg-blue-600 text-white text-xs px-2">{item.unreadCount}</span>}</div></button>)}</div>
        <Link className="px-3 pb-3 text-xs text-slate-500" to="/admin/contacts">Yêu cầu liên hệ cũ</Link>
      </aside>}
      <section className={`min-h-0 flex flex-col ${admin && !selected ? 'hidden md:flex' : ''}`}>
        <header className="border-b border-slate-100 px-4 sm:px-6 py-4 flex items-center gap-3">
          {admin && <button aria-label="Quay lại hộp thư" type="button" className="md:hidden p-2" disabled={busy} onClick={() => setSelected(null)}><ArrowLeft className="w-5 h-5" /></button>}
          <span className="w-10 h-10 shrink-0 bg-blue-100 text-blue-700 font-bold rounded-full flex items-center justify-center">{admin ? (selected?.name || 'K').charAt(0).toUpperCase() : 'G'}</span><div className="min-w-0 flex-1"><h2 className="font-semibold truncate">{admin ? selected?.name || 'Chọn một hội thoại' : 'Admin · DAT Music Center'}</h2><p className="text-xs text-slate-500 truncate">{admin ? selected?.email : connection === 'connected' ? 'Cập nhật tin nhắn trực tiếp' : 'Đang kết nối, tin nhắn được lưu an toàn'}</p></div>{id && <Button type="button" variant="ghost" size="sm" disabled={busy} aria-label="Xóa đoạn chat" onClick={deleteConversation}><Trash2 className="w-4 h-4" /><span className="hidden sm:inline">Xóa đoạn chat</span></Button>}
        </header>
        {loadError && <div role="alert" className="p-3 bg-amber-50 text-amber-800 text-sm flex items-center gap-2"><span className="flex-1">{loadError}</span><Button variant="ghost" size="sm" aria-label="Tải lại tin nhắn" onClick={() => (admin ? refresh() : start(token ? {} : { name: guest?.name, email: guest?.email })).catch(() => {})}><RefreshCw className="w-4 h-4" /></Button></div>}
        <div ref={viewport} className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4 bg-background" role="log" aria-label="Tin nhắn" aria-live="polite" onScroll={event => {
          const node = event.currentTarget; nearBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100;
          if (nearBottom.current) window.dispatchEvent(new Event('chat:visible'));
        }}>
          {admin && !id ? <div className="h-full flex flex-col justify-center items-center text-center text-slate-400 gap-3"><MessageCircle className="w-12 h-12" /><p>Chọn một người để xem tin nhắn và trả lời.</p></div> : !ready ? <p className="text-sm text-slate-500">Đang mở cuộc trò chuyện...</p> : !shown.length ? <div className="h-full flex flex-col justify-center items-center text-center gap-3 text-slate-500"><MessageCircle className="w-10 h-10 text-blue-400" /><p className="font-semibold text-slate-700">Bạn có thể nhắn tin ngay tại đây</p><p className="text-sm max-w-sm">Hỏi về khóa học, lịch dạy, thanh toán hoặc bất kỳ hỗ trợ nào bạn cần.</p></div> : <>
            {conversation.hasMore && <div className="text-center"><Button size="sm" variant="secondary" loading={olderBusy} onClick={older}>Xem tin nhắn trước</Button></div>}
            {shown.map(message => {
              const own = admin ? message.authorType === 'admin' : message.authorType !== 'admin';
              const read = own && conversation.otherReadId && message._id <= conversation.otherReadId;
              return <div key={message._id} className={`flex flex-col ${own ? 'items-end' : 'items-start'}`}><div className={`max-w-[88%] sm:max-w-[75%] rounded-lg px-4 py-3 ${own ? 'bg-blue-600 text-white rounded-br-md' : 'bg-white border border-slate-200 text-slate-800 rounded-bl-md'}`}><p className="text-xs mb-1 opacity-75">{message.senderName}</p><p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{message.recalledAt ? 'Tin nhắn đã được thu hồi' : message.text}</p></div><p className="text-xs text-slate-400 mt-1.5 flex items-center gap-1">{time(message.sentAt)}{message.editedAt && !message.recalledAt && ' · Đã sửa'}{own && <><CheckCheck className={`w-3.5 h-3.5 ${read ? 'text-blue-600' : ''}`} />{read ? 'Đã xem' : 'Đã gửi'}</>}</p>{own && !message.recalledAt && <div className="flex gap-1 mt-1"><button type="button" disabled={busy} className="text-xs text-slate-500 hover:text-blue-700 flex items-center gap-1" onClick={() => { setEditingId(message._id); setText(message.text); }}><Pencil className="w-3 h-3" />Sửa</button><button type="button" disabled={busy} className="text-xs text-slate-500 hover:text-red-700 flex items-center gap-1" onClick={() => recall(message)}><RotateCcw className="w-3 h-3" />Thu hồi</button></div>}</div>;
            })}
          </>}
        </div>
        {error && <p role="alert" className="px-4 py-2 text-red-600 text-sm">{error}</p>}
        <form className="border-t border-slate-200 bg-white p-3 sm:p-4 flex gap-2 items-end" onSubmit={send}>
          <textarea aria-label="Nhập tin nhắn" placeholder={admin ? 'Nhập tin nhắn phản hồi...' : 'Nhập tin nhắn cho admin...'} rows={2} maxLength={4000} disabled={!id || busy} value={text} onChange={event => setText(event.target.value)} onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form.requestSubmit(); }
          }} className="min-w-0 flex-1 resize-none bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-50" />
          {editingId && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setEditingId(null); setText(''); }}>Hủy</Button>}<Button type="submit" aria-label={editingId ? 'Lưu tin nhắn' : 'Gửi tin nhắn'} disabled={!id || !text.trim()} loading={busy}><Send className="w-5 h-5" /><span className="hidden sm:inline">{editingId ? 'Lưu' : 'Gửi'}</span></Button>
        </form>
      </section>
    </div>}
  </div>;
}
