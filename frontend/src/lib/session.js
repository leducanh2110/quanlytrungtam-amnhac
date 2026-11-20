export function storedToken() {
  try { return localStorage.getItem('token'); } catch { return null; }
}
let token = storedToken();
let revision = 0;
let invalid = false;
export const apiSession = () => ({ token, revision, invalid });
export function setApiToken(value) {
  if (token !== value || invalid) revision++;
  token = value; invalid = false;
}
export function invalidateApiSession() {
  token = null; revision++; invalid = true;
}
export function requireCurrentSession() {
  if (!invalid && token !== storedToken()) {
    invalidateApiSession();
    window.dispatchEvent(new Event('auth:session-changed'));
  }
  return !invalid;
}
