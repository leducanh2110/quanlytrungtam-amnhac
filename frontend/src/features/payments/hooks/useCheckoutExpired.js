import { useEffect, useState } from 'react';
export default function useCheckoutExpired(order) {
  const [now, setNow] = useState(() => Date.now());
  const deadline = order?.expiresAt ? new Date(order.expiresAt).getTime() : 0;
  useEffect(() => {
    if (!deadline || order?.status === 'paid' || order?.status === 'cancelled') return;
    let timer;
    const update = () => { clearTimeout(timer); const current = Date.now(); setNow(current); if (current < deadline) timer = setTimeout(update, deadline - current); };
    update(); window.addEventListener('focus', update); document.addEventListener('visibilitychange', update);
    return () => { clearTimeout(timer); window.removeEventListener('focus', update); document.removeEventListener('visibilitychange', update); };
  }, [deadline, order?.status]);
  return order?.status === 'cancelled' || (order?.status !== 'paid' && !!deadline && now >= deadline);
}
