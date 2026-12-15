export async function api(path,options={}) {
 if(typeof window==='undefined'||window.location.origin!=='http://127.0.0.1:5172')throw Error('Mock preview origin required');
 if(typeof path!=='string'||!/^\/(?!\/)/.test(path)||/[\\#\s]/.test(path))throw Error('Invalid mock path');
 const url=new URL('/__mock/api'+path,window.location.origin);
 if(url.origin!==window.location.origin||!url.pathname.startsWith('/__mock/api/'))throw Error('Invalid mock path');
 const response=await fetch(url,{method:options.method||'GET',body:options.body,signal:options.signal,credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json','X-BlueCode-Preview':'synthetic-only'}});
 if(response.headers.get('X-BlueCode-Mock')!=='1')throw Error('Not the mock server');
 const data=await response.json();if(!response.ok)throw Object.assign(Error(data.error||data.message||'Mock request failed'),{status:response.status,code:data.code});return data;
}
