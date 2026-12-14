let readiness = null;
let readyUntil = 0;

// Wake an idle Render instance as soon as the app opens. The promise is shared
// with login so the credential request can follow the warm-up request.
export function warmBackend() {
  if (Date.now() < readyUntil) return Promise.resolve(true);
  if (readiness) return readiness;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 65_000);
  readiness = fetch('/api/health/live', { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
    .then(response => {
      if (!response.ok) throw new Error(`Backend readiness returned ${response.status}`);
      readyUntil = Date.now() + 20_000;
      return true;
    })
    .catch(() => false)
    .finally(() => { clearTimeout(timeout); readiness = null; });

  return readiness;
}
