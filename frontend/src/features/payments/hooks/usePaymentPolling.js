import { useCallback, useState } from 'react';
import usePolling from '../../../hooks/usePolling.js';

// Track read failures separately from checkout/resend failures. A failed read
// never changes an order's payment status or creates another checkout.
export default function usePaymentPolling(fetcher, { enabled, requestKey, immediate = false, onUpdate, onUnavailable, watchDelivery = false } = {}) {
  const [snapshot, setSnapshot] = useState({ key: null });
  const poll = useCallback(async config => {
    setSnapshot(current => ({ ...(current.key === requestKey ? current : {}), key: requestKey, checking: true }));
    try {
      const { data } = await fetcher(config);
      if (config.signal.aborted) return false;
      onUpdate(data);
      setSnapshot({ key: requestKey, checking: false, error: '', checkedAt: Date.now() });
      return data.status === 'pending' || (watchDelivery && data.status === 'paid' && !data.emailSentAt && data.emailDeliveryState !== 'uncertain');
    } catch (error) {
      if (config.signal.aborted || error.code === 'ERR_CANCELED') return false;
      const denied = [401, 403, 404].includes(error.response?.status);
      if (denied) onUnavailable?.();
      setSnapshot(current => ({ ...current, key: requestKey, checking: false,
        error: error.response?.data?.message || 'Chưa thể kiểm tra trạng thái thanh toán. Hệ thống sẽ thử lại.' }));
      return !denied;
    }
  }, [fetcher, onUpdate, onUnavailable, requestKey, watchDelivery]);
  const refresh = usePolling(poll, { enabled, immediate, requestKey });
  return { refresh, ...(enabled && snapshot.key === requestKey ? snapshot : { checking: false, error: '', checkedAt: null }) };
}
