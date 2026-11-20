import { useEffect, useState } from 'react';
export default function useCheckoutExpired(order) {
  const [now, setNow] = useState(() => Date.now());
  const deadline = order?.expiresAt ? new Date(order.expiresAt).getTime() : 0;
  useEffect(() => {
    if (!deadline || order?.status === 'paid') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline, order?.status]);
  return order?.status !== 'paid' && !!deadline && now >= deadline;
}
