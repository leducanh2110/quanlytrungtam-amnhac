import { useEffect, useState } from 'react';

// Associate each response with its request so old data/errors cannot appear as
// the result of a newer filter. Cleanup also prevents late responses winning.
export default function useRemoteData(key, fetcher, enabled = true, fallback = 'Không thể tải dữ liệu. Vui lòng thử lại.') {
  const [snapshot, setSnapshot] = useState({ key: null, data: null, error: '' });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    Promise.resolve().then(fetcher).then(response => {
      if (active) setSnapshot({ key, data: response.data, error: '' });
    }).catch(error => {
      if (active) setSnapshot({ key, data: null, error: error.response?.data?.message || fallback });
    });
    return () => { active = false; };
  }, [key, fetcher, enabled, fallback]);
  return { data: enabled && snapshot.key === key ? snapshot.data : null, loading: enabled && snapshot.key !== key,
    error: enabled && snapshot.key === key ? snapshot.error : '' };
}
