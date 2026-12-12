import { handleMockApi } from "./mock-backend/mockBackend";

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');
const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';
const TOKEN_KEY = 'bluecode_access_token';
const ADMIN_TOKEN_KEY = 'bluecode_admin_access_token';

const sessionEvent = 'bluecode-founder-session';
export function founderToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function subscribeFounderSession(listener) {
  const onStorage = event => {
    if (event.key === TOKEN_KEY || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(sessionEvent, listener);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(sessionEvent, listener);
  };
}

export function clearSession() {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem('bluecode_demo_session');
    window.dispatchEvent(new Event(sessionEvent));
  }
}

export async function api(path, options = {}) {
  if (USE_MOCK) {
    try {
      return await handleMockApi(path, options);
    } catch (err) {
      // If mock threw a valid rejected error (e.g. 401), rethrow it
      throw err;
    }
  }

  const token = founderToken();
  let response;
  try {
    const headers = new Headers(options.headers || {});
    headers.set('Content-Type', 'application/json');
    if (token && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    response = await fetch(`${BASE}${path}`, { credentials: 'omit', ...options, headers });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    error.message = `Cannot reach the BlueCode OS API at ${BASE}. Start the backend and try again.`;
    throw error;
  }

  const result = await response.json().catch(() => ({}));
  if (token !== founderToken()) throw new Error('The active session changed.');
  if (!response.ok) {
    if (response.status === 401 && token && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) clearSession();
    const error = new Error(result.error || `Request failed (${response.status})`);
    error.status = response.status;
    error.code = result.code;
    error.requestId = result.requestId;
    error.details = result.details;
    throw error;
  }

  if ((path === '/auth/login' || path === '/auth/register') && result.token) {
    localStorage.setItem(TOKEN_KEY, result.token);
    window.dispatchEvent(new Event(sessionEvent));
  }
  if (path === '/auth/logout') clearSession();
  return result;
}

export function clearAdminSession() {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export async function adminApi(path, options = {}) {
  if (USE_MOCK) throw new Error("Admin is not included in this founder demo.");
  let response;
  try {
    const headers = new Headers(options.headers || {});
    headers.set('Content-Type', 'application/json');
    const token = localStorage.getItem(ADMIN_TOKEN_KEY);
    if (token && path !== '/auth/login') headers.set('Authorization', `Bearer ${token}`);
    response = await fetch(`${BASE}/admin${path}`, { credentials: 'omit', ...options, headers });
  } catch (error) {
    error.message = `Cannot reach the BlueCode OS admin API at ${BASE}/admin. Start the backend and try again.`;
    throw error;
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') clearAdminSession();
    const error = new Error(result.error || `Admin request failed (${response.status})`);
    error.status = response.status; error.code = result.code; error.requestId = result.requestId; error.details = result.details;
    throw error;
  }
  if (path === '/auth/login' && result.token) localStorage.setItem(ADMIN_TOKEN_KEY, result.token);
  if (path === '/auth/logout') clearAdminSession();
  return result;
}

export const postAdmin = (path, data) => adminApi(path, { method: 'POST', body: JSON.stringify(data) });
export const patchAdmin = (path, data) => adminApi(path, { method: 'PATCH', body: JSON.stringify(data) });
export const post = (path, data) => api(path, { method: 'POST', body: JSON.stringify(data) });
