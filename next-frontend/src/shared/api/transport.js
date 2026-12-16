// Internal transport: production wiring remains disabled by the passive client.
export class ApiError extends Error {
  constructor(status, payload = {}) {
    super(typeof payload.error === 'string' ? payload.error : `Request failed (${status})`);
    Object.assign(this, {name:'ApiError', status, code:payload.code, details:payload.details, requestId:typeof payload.requestId === 'string' ? payload.requestId : undefined});
  }
}
const noRefresh = new Set(['/mail/auth/callback','/auth/login','/auth/register','/auth/refresh','/auth/logout','/auth/forgot-password','/auth/verify-otp','/auth/reset-password']);
export function createTransport({base, fetcher, session}) {
  let refreshing;
  const root = new URL(base);
  if (!['http:','https:'].includes(root.protocol) || root.username || root.password || root.search || root.hash || !root.pathname.endsWith('/api/')) throw Error('Invalid API base');
  const send = async (url, options) => {
    const headers = new Headers(options.headers);
    headers.set('Content-Type','application/json');
    headers.set('X-CSRF-Token','bluecode-browser');
    headers.delete('Authorization');
    return fetcher(url, {...options, headers, credentials:'include', redirect:'error', cache:'no-store'});
  };
  async function refresh(epoch) {
    if (!refreshing || refreshing.epoch !== epoch) {
      const entry = {epoch};
      entry.promise = send(new URL('auth/refresh',root),{method:'POST'}).then(r=>r.ok).finally(()=>{if(refreshing===entry) refreshing=undefined;});
      refreshing=entry;
    }
    return refreshing.promise;
  }
  return async function request(path, options = {}) {
    if (typeof path !== 'string' || !/^\/(?!\/)/.test(path) || /[\\#\s]/.test(path)) throw Error('Invalid API path');
    if (/%(?:2f|5c|2e|25|00)/i.test(path.split('?')[0])) throw Error('Invalid API path');
    const url = new URL(path.slice(1),root);
    if (url.origin!==root.origin || !url.pathname.startsWith(root.pathname)) throw Error('Invalid API path');
    const epoch=session.snapshot();
    const current=()=>{if(session.snapshot()!==epoch) throw Error('Session changed'); options.signal?.throwIfAborted();};
    const method=(options.method||'GET').toUpperCase();
    current();
    let response=await send(url,{...options,method});
    current();
    if(response.status===401 && ['GET','HEAD'].includes(method) && !noRefresh.has('/'+url.pathname.slice(root.pathname.length))) {
      // A failed refresh cannot restore an already unauthorized session.
      const restored=await refresh(epoch).catch(()=>false);
      if(restored) {current(); response=await send(url,{...options,method}); current();}
      else {current(); session.clear(); throw new ApiError(401);}
    }
    const payload=await response.json().catch(()=>null);
    current();
    if(!response.ok) throw new ApiError(response.status,payload??{});
    if(path==='/auth/logout' || path==='/auth/login' || path==='/auth/register') session.clear();
    if(payload===null && response.status!==204 && method!=='HEAD') throw Error('Invalid API response');
    return payload;
  };
}
