import axios from 'axios';
const client = axios.create({ baseURL: '/api/chat', timeout: 60000 });
export const chatHeaders = (token, guestToken) => token ? { Authorization: `Bearer ${token}` }
  : guestToken ? { 'X-Chat-Token': guestToken } : {};
export function readChatGuest() {
  try {
    const value = JSON.parse(localStorage.getItem('guitar-chat-guest') || 'null');
    return value && /^[a-f0-9]{64}$/.test(value.token) ? value : null;
  } catch { return null; }
}
export function createChatGuest(name, email) {
  const value = { name: name.trim(), email: email.trim(), token: Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('') };
  // Persist before requesting a session so retrying a failed request cannot lose it.
  localStorage.setItem('guitar-chat-guest', JSON.stringify(value));
  return value;
}
export function chatClient(token, guestToken) {
  const config = { headers: chatHeaders(token, guestToken) };
  return {
    session: data => client.post('/session', data, config),
    inbox: (group, request) => client.get('/inbox', { ...request, ...config, params: { group } }),
    messages: (id, before, request) => client.get(`/${id}/messages`, { ...request, ...config, params: before ? { before } : {} }),
    send: (id, text, clientId) => client.post(`/${id}/messages`, { text, clientId }, config),
    read: (id, messageId) => client.post(`/${id}/read`, { messageId }, config),
    edit: (id, messageId, text) => client.patch(`/${id}/messages/${messageId}`, { text }, config),
    recall: (id, messageId) => client.post(`/${id}/messages/${messageId}/recall`, {}, config),
    deleteConversation: id => client.delete(`/${id}`, config),
  };
}

// Fetch supports authenticated SSE headers; no JWT or guest token is put in a URL.
export function subscribeChat(token, guestToken, onUpdate, onStatus) {
  const controller = new AbortController();
  let timer;
  let wake;
  const wait = () => new Promise(resolve => { wake = resolve; timer = setTimeout(resolve, 2000); });
  const run = async () => {
    while (!controller.signal.aborted) {
      try {
        const response = await fetch('/api/chat/events', { headers: chatHeaders(token, guestToken), signal: controller.signal });
        if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) {
          onStatus('reconnecting');
          if ([401, 403, 404].includes(response.status)) return;
          await wait(); continue;
        }
        onStatus('connected');
        const reader = response.body.getReader();
        const decoder = new TextDecoder(); let buffer = '';
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read(); if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
          let end;
          while ((end = buffer.indexOf('\n\n')) !== -1) {
            const event = buffer.slice(0, end); buffer = buffer.slice(end + 2);
            if (event.startsWith('event: update') || event.startsWith('event: ready')) onUpdate();
          }
        }
      } catch { if (controller.signal.aborted) return; }
      if (!controller.signal.aborted) { onStatus('reconnecting'); await wait(); }
    }
  };
  run();
  return () => { controller.abort(); clearTimeout(timer); wake?.(); };
}
