// Opt-in disposable acceptance. No inherited application environment or persistent browser profile.
import {spawn} from 'node:child_process';
import {access,mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {smoke,verify} from './restricted-launch.mjs';
import {seedOwners} from './restricted-fixtures.mjs';

const web='http://127.0.0.1:5172',api='http://127.0.0.1:4000';
const cwd=fileURLToPath(new URL('../../next-frontend/',import.meta.url));
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|home|userprofile|localappdata|appdata|comspec)$/i.test(k)));
const browserPath='C:/Program Files/Google/Chrome/Application/chrome.exe';
await access(browserPath);
const controller=new AbortController();
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>controller.abort());
async function wait(label,fn,timeout=20000){
 const end=Date.now()+timeout;
 while(Date.now()<end){
  controller.signal.throwIfAborted();
  const value=await fn();
  if(value)return value;
  await sleep(200);
 }
 throw Error('Timeout: '+label);
}
async function stop(child){
 if(child?.pid&&child.exitCode===null&&child.signalCode===null){
  child.kill();
  await Promise.race([new Promise(resolve=>child.once('exit',resolve)),sleep(5000,undefined,{ref:false})]);
  if(child.exitCode===null&&child.signalCode===null)throw Error('Child shutdown timed out');
 }
}
async function mounted(child,signal,db){
 await verify(child,signal);
 const accounts=await seedOwners(db);
 if((await readdir(cwd)).some(n=>/^\.env(?:\.(?:development|local|development\.local))?$/i.test(n)))throw Error('Use a Next directory without local environment files');
 const profile=await mkdtemp(join(tmpdir(),'bc-restricted-browser-'));
 let next,chrome,ws;
 try{
  next=spawn(process.execPath,['-e',"require('next/dist/server/lib/start-server').startServer({dir:process.cwd(),hostname:'127.0.0.1',port:5172,allowRetry:false,isDev:true})"],{
   cwd,env:{...env,__NEXT_DEV_SERVER:'1',TURBOPACK:'1',NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_BLUECODE_RESTRICTED:'1'},
   stdio:['ignore','ignore','inherit'],windowsHide:true});
  await wait('Next.js',async()=>{
   if(next.exitCode!==null)throw Error('Next exited');
   return fetch(web+'/login',{redirect:'error'}).then(r=>{if(!r.ok)throw Error('Next login HTTP '+r.status);return true;},()=>false);
  });
  chrome=spawn(browserPath,['--headless=new','--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check','--proxy-server=127.0.0.1:1','--proxy-bypass-list=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{env,windowsHide:true,stdio:'ignore'});
  const port=await wait('isolated Chrome',async()=>{try{return (await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0];}catch{return false;}});
  const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
  let seq=0,hydration=false,actionsView=false;
  const pending=new Map(),responses=[],blocked=[];
  function send(method,params={}){
   return new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('Chrome timeout '+method));},15000);
    pending.set(id,r=>{clearTimeout(timer);pending.delete(id);if(r.error)reject(Error(method+' failed'));else resolve(r.result);});
    ws.send(JSON.stringify({method,params,id}));
   });
  }
  ws.onmessage=({data})=>{
   const {id,method,params,...rest}=JSON.parse(data);
   if(id)return pending.get(id)?.(rest);
   if(method==='Fetch.requestPaused'){
    const {request,requestId}=params,u=new URL(request.url);
    const permitted=u.origin===web||(u.origin===api&&(['GET','OPTIONS'].includes(request.method)||
     (request.method==='POST'&&['/api/auth/login','/api/auth/logout','/api/auth/refresh'].includes(u.pathname))));
    if(!permitted)blocked.push(u.origin);
    send(permitted?'Fetch.continueRequest':'Fetch.failRequest',permitted?{requestId}:{requestId,errorReason:'BlockedByClient'}).catch(()=>{});
   }
   if(method==='Network.responseReceived'){
    const r=params.response,u=new URL(r.url);
    if(u.origin===api&&params.type!=='Preflight'){
     responses.push([u.pathname,r.status]);
     if(u.pathname==='/api/dashboard'&&u.search==='?view=actions'&&r.status===200)actionsView=true;
    }
   }
   if(['Runtime.consoleAPICalled','Runtime.exceptionThrown'].includes(method)&&/hydration|hydrated|did not match|maximum update depth/i.test(JSON.stringify(params)))hydration=true;
  };
  for(const name of ['Page','Runtime','Network','Fetch'])await send(name+'.enable');
  async function evalPage(expression){
   const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
   if(r.exceptionDetails)throw Error('Page evaluation failed');
   return r.result.value;
  }
  const text=()=>evalPage('document.body?.innerText||""');
  const shown=s=>wait(s,async()=> (await text()).toLowerCase().includes(s.toLowerCase()));
  const link=prefix=>evalPage('Array.from(document.links).find(a=>a.getAttribute("href")?.startsWith('+JSON.stringify(prefix)+'))?.getAttribute("href")');
  const locked=label=>evalPage('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==='+JSON.stringify(label)+'&&b.disabled)');
  const navigate=async path=>{
   const old=await evalPage('performance.timeOrigin');
   await send('Page.navigate',{url:web+path});
   await wait(path,()=>evalPage('performance.timeOrigin!=='+old+' && document.readyState!=="loading"').catch(()=>false));
  };
  const seen=(path,status=200)=>responses.some(([p,s])=>p==='/api/'+path&&s===status);
  const login=async({email,password},invalid=false)=>{
   await wait('login form',()=>evalPage('!!document.querySelector("#account-email")'));
   await sleep(400);
   await evalPage(`(()=>{
    for(const [id,value] of Object.entries(${JSON.stringify({'account-email':email,'account-password':invalid?'invalid-fixture':password})})){
     const el=document.getElementById(id);
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);
     el.dispatchEvent(new Event('input',{bubbles:true}));
    }
   })()`);
   await sleep(150);
   await evalPage('document.querySelector("#account-email").form.requestSubmit()');
   if(invalid){await wait('invalid login',()=>seen('auth/login',401));await shown('Sign in unavailable');}
   else await wait('dashboard after login',()=>seen('dashboard'));
  };
  try{
   await navigate('/dashboard');
   await shown('Work email');
   assert.ok(seen('auth/me',401));
   await login(accounts[0],true);
   await login(accounts[0]);
   await shown('Amber Founder');
   console.log('PASS route guard, invalid login, owner login and dashboard');
   const cookies=(await send('Network.getCookies',{urls:[api+'/api/auth/me']})).cookies;
   for(const key of ['bc_access','bc_refresh'])assert.ok(cookies.some(c=>c.name===key&&c.httpOnly&&c.path==='/api'));
   await send('Network.deleteCookies',{name:'bc_access',url:api+'/api/auth/me'});
   responses.length=0;
   await navigate('/dashboard');
   await shown('Amber Founder');
   assert.ok(seen('auth/refresh')&&seen('auth/me')&&seen('dashboard'));
   console.log('PASS HttpOnly cookies, missing access cookie rotation, restored dashboard');
   let history,contacts;
   await shown('Prospects in workspace');
   await shown('Amber Workspace');
   const values=await evalPage('Array.from(document.querySelectorAll(".stats-grid .stat-value"),e=>e.textContent)');
   assert.equal(values[0],'1');
   assert.equal(values[3],'0');
   console.log('PASS dashboard workspace and KPI values',values);
   const pages=[
    ['icp-builder','icp/profiles','Amber Draft'],['icp-review','icp','Amber Target'],['prospects','prospects','Amber Company'],
    ['leads','leads','Amber Company'],['decision-makers','decision-makers','Amber Contact'],
    ['outreach','outreach','Amber Message'],['follow-ups','follow-ups'],['next-best-action','dashboard'],
    ['pipeline','pipeline','Amber Company'],['reports','reports'],['plans-pricing','subscriptions/plans'],['settings','settings']
   ];
   for(const [path,endpoint,expected] of pages){
    responses.length=0;
    await navigate('/'+path);
    await wait(path+' response',()=>seen(endpoint));
    if(expected)await shown(expected);
    if(path==='icp-builder'){
     await shown('Amber Target');
     assert.ok(await locked('Edit ICP'));
     await evalPage('Array.from(document.querySelectorAll(".icp-profile-option")).find(b=>b.textContent.includes("Amber Draft")).click()');
     await shown('Review draft');
     const review=await evalPage('location.search');
     assert.ok(review.startsWith('?profile='));
     await navigate('/icp-review'+review);
     await shown('Amber Draft');
     assert.ok(await locked('Approve ICP'));
    }
    if(path==='prospects'){
     assert.ok(await locked('Search Prospects'));
     history=await link('/prospects?prospectId=');
     assert.ok(history);
    }
    if(path==='leads'){
     contacts=await link('/decision-makers?icpId=');
     assert.ok(contacts?.includes('prospectId='));
    }
    if(path==='decision-makers')assert.ok(await locked('Make primary'));
    if(path==='next-best-action'){
     assert.ok(actionsView);
     await shown("Today's recommendation");
     console.log('Recommendation:',await evalPage('document.querySelector(".nba-daily-recommendation h3")?.textContent'));
    }
    if(path==='reports')await shown('Verified completed reporting cycle required');
    if(path==='plans-pricing'){
     await shown('Cancel trial');
     assert.ok(await locked('Cancel trial'));
    }
    if(path==='settings')await wait('workspace form',()=>evalPage('Array.from(document.querySelectorAll("input")).some(e=>e.value==="Amber Workspace")'));
    if(path==='follow-ups'){
     await evalPage('Array.from(document.querySelectorAll("[aria-label=\\"Filter by status\\"] button")).find(b=>b.textContent==="History").click()');
     await shown('Replied');
    }
    await sleep(450);
    assert.ok(!(await text()).includes('Cobalt'));
    assert.ok(!responses.some(([,s])=>s>=400));
    console.log('PASS',path,JSON.stringify(responses));
   }
   for(const [href,suffix,expected] of [[history,'intelligence','Qualification history'],[contacts,'decision-makers','Amber Contact']]){
    responses.length=0;
    await navigate(href);
    await wait('scoped '+suffix,()=>responses.some(([p,s])=>s===200&&p.startsWith('/api/prospects/')&&p.endsWith('/'+suffix)));
    await shown(expected);
    assert.ok(!(await text()).includes('Cobalt'));
    console.log('PASS scoped',suffix);
   }
   await navigate('/onboarding');
   await wait('onboarding redirect',()=>evalPage("location.pathname==='/dashboard'"));
   await shown('Amber Founder');
   await evalPage('document.querySelector(".bc-profile").click()');
   await wait('logout button',()=>evalPage('!!document.querySelector(".bc-profile-menu .bc-logout")'));
   await evalPage('document.querySelector(".bc-profile-menu .bc-logout").click()');
   await shown('Work email');
   assert.ok(seen('auth/logout')&&!(await text()).includes('Amber'));
   responses.length=0;
   await login(accounts[1]);
   await shown('Cobalt Founder');
   await navigate('/prospects');
   await shown('Cobalt Company');
   assert.ok(!(await text()).includes('Amber'));
   responses.length=0;
   await navigate(contacts);
   await wait('other workspace reference',()=>responses.some(([p,s])=>p.startsWith('/api/prospects/')&&p.endsWith('/decision-makers')&&[200,403,404].includes(s)));
   await sleep(350);
   assert.ok(!(await text()).includes('Amber'));
   console.log('PASS prior workspace contact link isolated',JSON.stringify(responses));
   for(const name of ['bc_access','bc_refresh'])await send('Network.deleteCookies',{name,url:api+'/api/auth/me'});
   responses.length=0;
   await navigate('/prospects');
   await shown('Work email');
   assert.ok(seen('auth/me',401)&&!seen('prospects')&&!(await text()).includes('Cobalt'));
   assert.equal(hydration,false);
   assert.deepEqual(blocked,[]);
   console.log('PASS onboarding gate, logout, workspace switch, isolated reads, no hydration warnings or off-origin requests');
  }catch(err){
   console.error('Page:',await evalPage('location.pathname').catch(()=>'unavailable'));
   console.error('Observed statuses',JSON.stringify(responses.slice(-16)),'blocked',blocked.length,'hydration',hydration);
   throw err;
  }
 }finally{
  ws?.close();
  try{await stop(chrome);}finally{await stop(next);}
  await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:300});
 }
}
await smoke({check:mounted,signal:controller.signal});
console.log('PASS restricted browser and owned cleanup');
