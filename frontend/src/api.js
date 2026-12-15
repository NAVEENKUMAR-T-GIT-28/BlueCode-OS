

const BASE = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:4000/api').replace(/\/$/, '');
if (import.meta.env.DEV && BASE !== 'http://127.0.0.1:4000/api')
  throw new Error('Development VITE_API_URL must be http://127.0.0.1:4000/api.');
const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';
const TOKEN_KEY = 'bluecode_access_token';
const ADMIN_TOKEN_KEY = 'bluecode_admin_access_token';

const sessionEvent='bluecode-founder-session';
let generation=0,refreshing;
localStorage.removeItem(TOKEN_KEY);
export const founderToken=()=>generation;
export function subscribeFounderSession(listener){window.addEventListener(sessionEvent,listener);return ()=>window.removeEventListener(sessionEvent,listener);}
export function clearSession(){localStorage.removeItem(TOKEN_KEY);localStorage.removeItem('bluecode_demo_session');generation++;window.dispatchEvent(new Event(sessionEvent));}
async function refresh(){if(!refreshing)refreshing=fetch(BASE+'/auth/refresh',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-CSRF-Token':'bluecode-browser'}}).then(r=>r.ok).finally(()=>{refreshing=null;});return refreshing;}
export async function api(path,options={}){
 const headers=new Headers(options.headers||{});headers.set('Content-Type','application/json');headers.set('X-CSRF-Token','bluecode-browser');headers.delete('Authorization');
 const request=()=>fetch(BASE+path,{...options,credentials:'include',headers});
 let response=await request();
 if(response.status===401&&!['/auth/login','/auth/register','/auth/refresh','/auth/logout','/auth/forgot-password','/auth/verify-otp','/auth/reset-password'].includes(path)&&await refresh())response=await request();
 const result=await response.json().catch(()=>({}));
 if(!response.ok){const error=new Error(result.error||`Request failed (${response.status})`);Object.assign(error,{status:response.status,code:result.code,details:result.details});throw error;}
 if(path==='/auth/logout')clearSession();return result;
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
