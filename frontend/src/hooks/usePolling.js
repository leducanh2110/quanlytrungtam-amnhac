import { useCallback, useEffect, useRef } from 'react';
import { createPoller } from '../lib/polling.js';

export default function usePolling(task, { interval = 5000, enabled = true, immediate = true, requestKey = '' } = {}) {
  const latest = useRef(task), handle = useRef(null);
  useEffect(() => { latest.current = task; }, [task]);
  useEffect(() => {
    if (!enabled) return;
    const poller = createPoller(config => latest.current(config), { interval, visible: () => !document.hidden });
    handle.current = poller;
    const wake = () => document.hidden ? poller.pause() : poller.refresh();
    document.addEventListener('visibilitychange', wake); window.addEventListener('focus', wake);
    poller.start(immediate);
    return () => { handle.current = null; poller.stop(); document.removeEventListener('visibilitychange', wake); window.removeEventListener('focus', wake); };
  }, [enabled, immediate, interval, requestKey]);
  return useCallback(() => handle.current?.refresh() || Promise.resolve(), []);
}
