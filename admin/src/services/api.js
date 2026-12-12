const base=(import.meta.env.VITE_ADMIN_API_URL || '/api/admin').replace(/\/$/,'');
const key='bluecode_admin_access';
export const session={
 get:()=>sessionStorage.getItem(key),
 set:token=>{if(token!==session.get())clearCatalog();sessionStorage.setItem(key,token);},
 clear:()=>{clearCatalog();sessionStorage.removeItem(key);}
};
export async function request(path,{method='GET',body,signal}={}){
 const token=session.get();
 const response=await fetch(base+'/'+path,{method,signal,credentials:'omit',cache:'no-store',
  headers:{...(token&&{Authorization:'Bearer '+token}),...(body&&{'Content-Type':'application/json'})},
  ...(body&&{body:JSON.stringify(body)})});
 if(response.status===401 && path!=='auth/login' && token===session.get()){
  session.clear();window.dispatchEvent(new Event('admin-session-ended'));
 }
 if(!response.ok){
  const result=await response.json().catch(()=>({}));
  throw new Error(result.error||'Request failed ('+response.status+')');
 }
 return response.status===204?null:response.json();
}

function read(path,query={},signal){const qs=new URLSearchParams(Object.entries(query).filter(([,v])=>v!==''&&v!=null));return request(path+(qs.size?'?'+qs:''),{signal});}
const list=path=>(query,signal)=>read(path,query,signal);
export const listDocumentAcceptances=list('document-acceptance-logs');
const item=path=>(id,query,signal)=>read(path.replace(':id',encodeURIComponent(id)),query,signal);
// A completed catalog is reusable for one minute within the same Admin session.
const catalogTTL = 60_000;
let catalog;
function clearCatalog() {
 catalog?.controller.abort();
 catalog = undefined;
}
async function loadCatalog(signal) {
 const data = [];
 for (let page = 1; ; page++) {
  const result = await read('plans', {pageSize:100, ...(page > 1 && {page})}, signal);
  data.push(...result.data);
  if (data.length >= result.pagination.total || !result.data.length) return {data};
 }
}
function planCatalog(signal) {
 signal?.throwIfAborted();
 const owner = session.get();
 if (catalog && (catalog.owner !== owner || Date.now() >= catalog.expires)) clearCatalog();
 if (!catalog) {
  const entry = {owner, controller:new AbortController(), readers:0, expires:Infinity};
  catalog = entry;
  entry.pending = loadCatalog(entry.controller.signal).then(result => {
   entry.value = result;
   entry.expires = Date.now() + catalogTTL;
   return result;
  }).catch(error => {
   if (catalog === entry) catalog = undefined;
   throw error;
  });
 }
 const entry = catalog;
 if (entry.value) return Promise.resolve(entry.value);
 entry.readers++;
 return new Promise((resolve,reject) => {
  let active = true;
  function release() {
   if (!active) return;
   active = false;
   signal?.removeEventListener('abort', abort);
   entry.readers--;
  }
  function abort() {
   release();
   reject(signal.reason);
   if (!entry.readers && !entry.value && catalog === entry) clearCatalog();
  }
  signal?.addEventListener('abort', abort, {once:true});
  entry.pending.then(value=>{release();resolve(value);},error=>{release();reject(error);});
 });
}
export const api={
 auth:{me:list('auth/me'),
  sessions:list('auth/sessions')},
 dashboard:{summary:list('dashboard'),
  trends:list('dashboard/trends'),
  features:list('dashboard/feature-usage'),
  recent:list('dashboard/recent-activity')},
 users:{summary:list('users/summary'),list:list('users'),
  detail:item('users/:id'),
  activity:item('users/:id/activity'),
  usage:item('users/:id/usage')},
 startups:{summary:list('startups/summary'),list:list('startups'),
  detail:item('startups/:id'),
  report:item('startups/:id/report'),
  users:item('startups/:id/users'),
  usage:item('startups/:id/usage'),
  subscriptions:item('startups/:id/subscriptions')},
 workspaces:{summary:list('workspaces/summary'),list:list('workspaces'),
  detail:item('workspaces/:id')},
 subscriptions:{catalog:planCatalog,summary:list('subscriptions/summary'),plans:list('plans'),
  plan:item('plans/:id'),
  list:list('subscriptions'),
  detail:item('subscriptions/:id')},
 activity:{list:list('activity'),
  summary:list('activity/summary'),
  features:list('activity/features')},
 usage:{list:list('ai-usage'),
  summary:list('ai-usage/summary')},
 prospects:{list:list('prospect-activity'),
  summary:list('prospect-activity/summary')},
 email:{list:list('email-activity'),
  summary:list('email-activity/summary'),
  campaigns:list('email-campaigns'),
  campaign:item('email-campaigns/:id'),
  deliveries:item('email-campaigns/:id/deliveries'),
  followups:list('followups'),
  followupSummary:list('followups/summary')},
 providers:{summary:list('providers'),
  hunter:list('providers/hunter/usage')},
 reports:{cards:list('reports/cards'),summary:list('reports/summary'),
  usage:list('reports/usage'),
  startups:list('reports/startups'),
  email:list('reports/email'),
  providers:list('reports/providers')},
 audit:{list:list('audit-events'),
  changes:item('audit-events/:id/changes'),
  founder:list('founder-audit'),
  system:list('system/status')},
 login:body=>request('auth/login',{method:'POST',body}),
 logout:()=>request('auth/logout',{method:'POST'}),
 revoke:id=>request('auth/sessions/'+encodeURIComponent(id),{method:'DELETE'}),
 status:(id,status)=>request('startups/'+encodeURIComponent(id)+'/status',{method:'PATCH',body:{status}}),
 updateSubscription:(id,body)=>request('subscriptions/'+encodeURIComponent(id),{method:'PATCH',body})
};
export async function downloadPage(dataset,query,columns){
 const {data}=await read('exports/'+encodeURIComponent(dataset),query);
 const escape=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 const lines=[columns.map(c=>c.label),...data.map(row=>columns.map(c=>c.value?c.value(row):row[c.key]))];
 const url=URL.createObjectURL(new Blob([lines.map(row=>row.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download=dataset+'-current-page.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
