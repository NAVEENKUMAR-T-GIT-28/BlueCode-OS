// Dedicated integration boundary; never mounted by the normal application.
const reads=new Set(['health','ready','auth/me','dashboard','startup','settings','icp','icp/profiles','prospects','leads','decision-makers','pipeline','reports','subscriptions/current','subscriptions/plans','subscriptions/history','subscriptions/usage','mail/auth/status','outreach','follow-ups','follow-ups/automation/status']);
const uuid='[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const detail=new RegExp(`^(?:prospects/${uuid}(?:/(?:intelligence|company-evidence|decision-makers))?|prospects/discovery-jobs/${uuid}|outreach/${uuid}|leads/${uuid}|follow-ups/${uuid})$`);
export const origin='http://127.0.0.1:5172';
export function allowed(method,target){
 if(typeof target!=='string'||!target.startsWith('/api/')||/[\\#\s]/.test(target))return false;
 const path=target.split('?')[0].slice(5);
 if(/%|\/\.{1,2}(?:\/|$)/.test(path))return false;
 if(method==='GET')return reads.has(path)||detail.test(path);
 return method==='POST'&&target==='/api/'+path&&['auth/login','auth/refresh','auth/logout'].includes(path);
}
export function gate(req,res,next){
 const method=req.method==='OPTIONS'?req.headers['access-control-request-method']:req.method;
 if((req.headers.origin&&req.headers.origin!==origin)||!allowed(method,req.originalUrl)|| (method==='POST'&&req.headers.origin!==origin))return res.status(403).json({success:false,code:'RESTRICTED_INTEGRATION',error:'Operation disabled'});
 next();
}
export function databaseFetch(fetcher){return (input,init={})=>{
 const url=new URL(input instanceof Request?input.url:input);
 if(url.origin!=='http://127.0.0.1:54042'||url.username||url.password||!url.pathname.startsWith('/rest/v1/'))throw Error('Restricted integration outbound request denied');
 url.pathname=url.pathname.slice('/rest/v1'.length);
 return fetcher(url,{...init,redirect:'error'});
};}
