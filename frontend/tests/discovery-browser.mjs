// Offline browser contract test. Run after npm run build; no backend is started.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
const chrome=process.env.BC_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const dist=resolve('dist'); await readFile(join(dist,'index.html'));
const profile=await mkdtemp(join(tmpdir(),'bc-dis08-'));
let grantUsed=false;
const calls=[],unexpected=[]; let remaining=100,job=null,lose=true,primary=false;
const rev='2026-01-01T00:00:00Z', approved={id:'approved',name:'Approved fixture',is_approved:true,approved_at:rev,updated_at:rev};
const row={id:'company',evaluation_id:'evaluation',icp_id:'approved',company:'Fixture Company',domain:'fixture.invalid',status:'qualified',current_revision:true,exact_fit_score:85,priority:'High',industry:'Software',source:'Synthetic evidence',contacts:[{id:'contact',name:'Fixture Contact',position:'CEO',email:'contact@fixture.invalid',primary:false}]};
const server=createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname.startsWith('/api/')){
 const path=u.pathname.slice(4),method=req.method; let body='';for await(const chunk of req)body+=chunk;
 const payload=body?JSON.parse(body):null; calls.push({path,method,payload,query:u.search});
 let data;
 if(method==='GET'&&path==='/auth/me')data={user:{id:'founder',startupId:'workspace',name:'Fixture Founder'},navigation:{onboardingComplete:true,setupComplete:true,startup:{}}};
 else if(method==='GET'&&path==='/ready')data={localProviders:{delivery:'blocked',hunter:grantUsed?'used':'ready',searchLimit:10}};
 else if(method==='GET'&&path==='/icp')data={startup:{product:grantUsed?'x'.repeat(600):'Product',problemSolved:'y'}};
 else if(method==='GET'&&path==='/icp/profiles')data={items:[approved,{...approved,id:'historical',name:'Historical fixture',updated_at:'2026-02-01T00:00:00Z'}]};
 else if(method==='GET'&&path==='/prospects/company/decision-makers'&&u.searchParams.get('icpId')==='approved')data={items:[row],total:1,limit:25};
 else if(method==='GET'&&path==='/mail/auth/status')data={configured:false,connected:false};
 else if(method==='GET'&&path==='/outreach'&&u.searchParams.get('prospect_id')==='company')data={outreach:[],total:0};
 else if(method==='GET'&&path==='/subscriptions/usage')data={categories:[{category:'prospects',remaining}]};
 else if(method==='GET'&&['/prospects','/leads','/decision-makers'].includes(path))data={items:[{...row,contacts:[{...row.contacts[0],primary}]}],limit:25,total:26,latestJob:u.searchParams.get('icpId')==='approved'?job:null};
 else if(method==='POST'&&path==='/prospects/discover'){
 if(lose){lose=false;await sleep(350);res.setHeader('X-BC-Fixture-Lost','1');res.setHeader('Content-Type','application/json');res.end('{}');return;}
 job={jobId:'job',icpId:'approved',requestedCount:25,effectiveCount:25,revision:rev,status:'discovering',discovered:1,evaluated:1,qualified:1,searched:1};data=job;
 }else if(method==='GET'&&path==='/prospects/discovery-jobs/job')data=job;
 else if(method==='POST'&&path==='/prospects/discovery-jobs/job/cancel'){job={...job,status:'cancelled'};data=job;}
 else if(method==='PATCH'&&path==='/decision-makers/contact'){primary=true;data={ok:true};}
 else{unexpected.push(method+' '+path);res.writeHead(500);res.end('{}');return;}
 res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
 }
 const file=resolve(dist,'.'+decodeURIComponent(u.pathname));
 assert(file===dist||file.startsWith(dist+sep));
 const target=extname(file)?file:join(dist,'index.html');
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
 res.setHeader('Content-Type',types[extname(target)]||'application/octet-stream');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'");
 res.end(await readFile(target));
 }catch{res.writeHead(404);res.end();}
});
let child,ws;const pending=new Map();let seq=0;
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 child=spawn(chrome,['--headless=new','--disable-background-networking','--disable-sync','--no-first-run','--no-default-browser-check','--proxy-server=127.0.0.1:1','--proxy-bypass-list=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let launchError;child.on('error',e=>launchError=e);
 async function wait(fn,label,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(launchError)throw launchError;const value=await fn();if(value)return value;await sleep(100);}console.error('Fixture calls:',JSON.stringify(calls));console.error('Unexpected:',JSON.stringify(unexpected));if(ws?.readyState===1){try{const snapshot=await send('Runtime.evaluate',{expression:`JSON.stringify({url:location.href,text:document.body?.innerText,buttons:[...document.querySelectorAll('button')].map(b=>({text:b.textContent,disabled:b.disabled})),keys:Object.keys(sessionStorage)})`,returnByValue:true});console.error('Browser state:',snapshot.result.value);}catch{}}throw Error('Timeout: '+label);}
 const port=await wait(async()=>{try{return (await readFile(join(profile,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0];}catch{return null;}},'Chrome startup');
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 function send(method,params={}){return new Promise((r,j)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method));},10000);pending.set(id,m=>{clearTimeout(timer);m.error?j(Error(JSON.stringify(m.error))):r(m.result);});ws.send(JSON.stringify({id,method,params}));});}
 ws.onmessage=event=>{const m=JSON.parse(event.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}else if(m.method==='Fetch.requestPaused'){
 const {request,requestId,responseStatusCode,responseHeaders}=m.params;const u=new URL(request.url);
 if(responseStatusCode!==undefined){const lost=responseHeaders?.some(h=>h.name.toLowerCase()==='x-bc-fixture-lost'&&h.value==='1');void send(lost?'Fetch.failRequest':'Fetch.continueResponse',lost?{requestId,errorReason:'Failed'}:{requestId}).catch(e=>unexpected.push('CDP response: '+e.message));return;}
 if(u.origin===origin)void send('Fetch.continueRequest',{requestId}).catch(()=>{});

 else{unexpected.push('External '+u.origin);void send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'}).catch(()=>{});}
 }};
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'},{urlPattern:origin+'/api/prospects/discover',requestStage:'Response'}]});
 // Rewrite only the API destination before application scripts run. No real API is contacted.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('bc-cookie-choice','essential-only');const originalFetch=window.fetch.bind(window);window.fetch=(input,init)=>{const u=new URL(typeof input==='string'?input:input.url,location.href);if(u.pathname.startsWith('/api/'))return originalFetch(location.origin+u.pathname+u.search,init);return originalFetch(input,init);};`});
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
 const button=name=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(name)})`;
 const ready=()=>wait(()=>evaluate(`!!document.querySelector('[aria-label="Filter by ICP"]') && !document.querySelector('.discovery-notice.is-loading')`),'Discovery ready');
 async function navigate(path){const previous=await evaluate('performance.timeOrigin');await send('Page.navigate',{url:origin+path});await wait(async()=>{try{return await evaluate(`location.href===${JSON.stringify(origin+path)} && performance.timeOrigin!==${previous}`);}catch{return false;}},'new document');await ready();}
 async function click(name){await wait(()=>evaluate(`!!(${button(name)})&&!(${button(name)}).disabled`),name);await evaluate(`${button(name)}.click()`);}
 const posts=()=>calls.filter(c=>c.path==='/prospects/discover'&&c.method==='POST');
 const pass=n=>console.log('PASS DIS08 '+n);
 await navigate('/prospects');assert.equal(posts().length,0);pass('B01');
 await navigate('/prospects?icpId=historical');assert(await evaluate(`${button('Search Prospects')}.disabled`));pass('B02');
 remaining=0;await navigate('/prospects?icpId=approved');assert(await evaluate(`${button('Search Prospects')}.disabled`));pass('B03');
 remaining=100;await navigate('/prospects?icpId=approved');await wait(()=>evaluate(`!${button('Search Prospects')}.disabled`),'enabled search');
 await evaluate(`(()=>{const b=${button('Search Prospects')};b.click();b.click()})()`);
 await wait(()=>posts().length>0,'first discovery POST');await wait(()=>evaluate(`!!document.querySelector('.discovery-notice.is-error')`),'lost response');assert.equal(posts().length,1);pass('B04');
 const key=posts()[0].payload.idempotencyKey;assert.match(key,/^[0-9a-f-]{36}$/i);assert(await evaluate(`Object.keys(sessionStorage).some(k=>sessionStorage.getItem(k)===${JSON.stringify(key)})`));pass('B05');
 await navigate('/prospects?icpId=approved');assert.equal(posts().length,1);await click('Search Prospects');await wait(()=>evaluate(`!!document.querySelector('.discovery-job')`),'job visible');assert.equal(posts().length,2);assert.deepEqual(posts()[0].payload,posts()[1].payload);pass('B06');
 const priorPolls=calls.filter(c=>c.path==='/prospects/discovery-jobs/job').length;await navigate('/prospects?icpId=approved');await wait(()=>evaluate(`!!document.querySelector('.discovery-job')`),'restored job');await wait(()=>calls.filter(c=>c.path==='/prospects/discovery-jobs/job').length>priorPolls,'poll after reload');assert.equal(posts().length,2);pass('B07');
 assert(!calls.some(c=>c.path.endsWith('/cancel')));await click('Cancel remaining work');await wait(()=>evaluate(`document.querySelector('.discovery-job')?.textContent.includes('cancelled')`),'cancelled');pass('B08');
 await click('Next');await wait(()=>calls.some(c=>c.path==='/prospects'&&new URLSearchParams(c.query).get('page')==='2'),'page 2');await evaluate(`(()=>{const e=document.querySelector('[aria-label="Search saved companies or domains"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'fixture');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);await wait(()=>calls.some(c=>new URLSearchParams(c.query).get('q')==='fixture'),'filter');assert.equal(posts().length,2);pass('B09');
 await navigate('/leads');
 await wait(()=>evaluate(`!!document.querySelector('.discovery-lead-row .lead-right')`),'lead row rendered');
 for(const width of [1440,1024,768,390]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:948,deviceScaleFactor:1,mobile:false});
   await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`);
   const layout=await evaluate(`(()=>{const row=document.querySelector('.discovery-lead-row'),main=row.querySelector('.lead-main'),actions=row.querySelector('.lead-right');const r=row.getBoundingClientRect(),m=main.getBoundingClientRect(),a=actions.getBoundingClientRect();return {width:r.width,main:m.width,below:a.top>=m.bottom-1,overflow:row.scrollWidth>row.clientWidth+1,actionOverflow:actions.scrollWidth>actions.clientWidth+1,find:!![...actions.querySelectorAll('button')].find(b=>b.textContent==='Find Decision Makers')};})()`);
   assert(layout.main>=layout.width-80,JSON.stringify({width,layout}));
   assert(layout.below&&!layout.overflow&&!layout.actionOverflow,JSON.stringify({width,layout}));
   if(process.env.BC_TEST_LOCAL==='1')assert(layout.find,'Local contact action missing');
 }
 await send('Emulation.clearDeviceMetricsOverride');pass('responsive lead content and actions');
 await navigate('/leads');assert(await evaluate(`document.body.innerText.includes('Fixture Company')`));await navigate('/decision-makers');assert(await evaluate(`document.body.innerText.includes('Fixture Contact')`));pass('B10');
 await click('Make primary');await wait(()=>calls.some(c=>c.method==='PATCH'),'primary');assert.deepEqual(calls.find(c=>c.method==='PATCH').payload,{primary:true,evaluationId:'evaluation'});await wait(()=>evaluate(`document.body.innerText.includes('Primary contact')`),'primary rendered');pass('B11');
 assert.deepEqual(unexpected,[]);assert.equal(posts().length,2);assert.equal(calls.filter(c=>c.method!=='GET').length,4);pass('B12');
 await navigate('/leads');
 const follow=async label=>{
    await wait(()=>evaluate(`[...document.links].some(a=>a.textContent.trim()===${JSON.stringify(label)})`),label);
    await evaluate(`[...document.links].find(a=>a.textContent.trim()===${JSON.stringify(label)}).click()`);
 };
 await follow('View decision makers');
 await follow('Prepare outreach');
 await wait(()=>evaluate(`document.querySelector('select.input')?.value==='contact' && !${button('Generate drafts')}.disabled`),'verified recipient');
 assert.equal(calls.filter(c=>c.method!=='GET').length,4);
 assert.deepEqual(unexpected,[]);pass('B13 navigation is read-only');
 if(process.env.BC_TEST_LOCAL==='1'){
   await wait(()=>evaluate("document.body.innerText.includes('Local delivery and replies are locked')"),'delivery guard');
   grantUsed=true;
   await navigate('/prospects?icpId=approved');
   await wait(()=>evaluate("document.body.innerText.includes('602/600') && document.body.innerText.includes('Paid contact lookups are off')"),'offering and provider limits');
   assert(await evaluate(`${button('Search Prospects')}.disabled`));
   assert.equal(calls.filter(c=>c.method!=='GET').length,4);
   assert.deepEqual(unexpected,[]);pass('B14 local grant and offering');
 }
 console.log('DIS08 BROWSER FIXTURE ACCEPTANCE PASSED');
}finally{ws?.close();if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),sleep(5000)]);}server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:300});}
