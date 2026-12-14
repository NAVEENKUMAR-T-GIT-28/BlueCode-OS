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
const profile=await mkdtemp(join(tmpdir(),'bc-fup09-'));
const calls=[],unexpected=[]; let lose=true;
const rev='2026-01-01T00:00:00Z';
let row={id:'sequence',actionable:true,outreach_id:'draft',stage:1,status:'due',revision_id:null,generation_epoch:0,approved:false,first_body:'',final_body:'',next_at:rev,original_sent_at:rev,original:{recipient:'contact@fixture.invalid',subject:'Fixture subject'},outreach:{prospects:{company:'Fixture Company',decision_makers:[]}},generationScope:{workspace:'workspace',founder:'founder'}};
const server=createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname.startsWith('/api/')){
 const path=u.pathname.slice(4),method=req.method; let body='';for await(const chunk of req)body+=chunk;
 const payload=body?JSON.parse(body):null; calls.push({path,method,payload,query:u.search});
 let data;
 if(method==='GET'&&path==='/auth/me')data={user:{id:'founder',startupId:'workspace',name:'Fixture Founder'},navigation:{onboardingComplete:true,setupComplete:true,startup:{}}};
 else if(method==='GET'&&path==='/follow-ups/automation/status')data={delays:{first:1,second:2}};
 else if(method==='GET'&&path==='/follow-ups'){await sleep(300);data={followUps:Number(u.searchParams.get('stage'))===row.stage?[row]:[],total:Number(u.searchParams.get('stage'))===row.stage?1:0};}
 else if(method==='PATCH'&&path==='/follow-ups/sequence'){
 assert.equal(payload.stage,row.stage);assert.equal(payload.revisionId,row.revision_id);
 if(payload.action==='generate'){
 if(lose){lose=false;res.setHeader('X-BC-Fixture-Lost','1');res.setHeader('Content-Type','application/json');res.end('{}');return;}
 row={...row,revision_id:'r1',first_body:'Generated fixture'};
 }else if(payload.action==='edit'){row={...row,revision_id:'r2',first_body:payload.body,approved:false};}
 else if(payload.action==='approve'){row={...row,approved:true};}
 else if(payload.action==='send'){assert.equal(payload.confirm,true);assert.equal(row.approved,true);row={...row,send_revision:row.revision_id,last_error:'Delivery uncertain'};}
 else if(payload.action==='pause'){row={...row,status:'paused',approved:false,send_revision:null};}
 else if(payload.action==='resume'){row={...row,status:'due',approved:false};}
 else throw Error('Unexpected action');
 data={action:payload.action};
 }else{unexpected.push(method+' '+path);res.writeHead(500);res.end('{}');return;}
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
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'},{urlPattern:origin+'/api/follow-ups/sequence',requestStage:'Response'}]});
 // Rewrite only the API destination before application scripts run. No real API is contacted.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('bc-cookie-choice','essential-only');const originalFetch=window.fetch.bind(window);window.fetch=(input,init)=>{const u=new URL(typeof input==='string'?input:input.url,location.href);if(u.pathname.startsWith('/api/'))return originalFetch(location.origin+u.pathname+u.search,init);return originalFetch(input,init);};`});
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
 const button=name=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(name)})`;
 const ready=()=>wait(()=>evaluate(`!!(${button('Manage')})`),'Follow-ups ready');
 async function navigate(){const previous=await evaluate('performance.timeOrigin');await send('Page.navigate',{url:origin+'/follow-ups'});await wait(async()=>{try{return await evaluate(`location.pathname==='/follow-ups' && performance.timeOrigin!==${previous}`);}catch{return false;}},'new document');await ready();}
 async function click(name){await wait(()=>evaluate(`!!(${button(name)})&&!(${button(name)}).disabled`),name);await evaluate(`${button(name)}.click()`);}
 const writes=()=>calls.filter(c=>c.method!=='GET');
 const pass=n=>console.log('PASS FUP09 '+n);
 async function manage(){await ready();await click('Manage');}
 await navigate();assert.equal(writes().length,0);await manage();pass('B01');
 await evaluate(`(()=>{const b=${button('Generate draft')};b.click();b.click()})()`);
 await wait(()=>writes().length===1,'generation PATCH');await wait(()=>evaluate(`!!document.querySelector('[role="alert"]')&&!${button('Generate draft')}.disabled`),'lost response');
 const first=writes()[0].payload;assert.match(first.requestId,/^[0-9a-f-]{36}$/i);pass('B02');
 await navigate();assert.equal(writes().length,1);await manage();await click('Generate draft');await wait(()=>writes().length===2,'retry');assert.deepEqual(writes()[1].payload,first);await manage();pass('B03');
 await evaluate(`(()=>{const e=document.querySelector('.bc-follow-card textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Edited fixture');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 assert(await evaluate(`${button('Approve follow-up')}.disabled`));await click('Save changes');await wait(()=>writes().length===3,'edit');assert.equal(writes()[2].payload.body,'Edited fixture');await manage();pass('B04');
 await click('Approve follow-up');await wait(()=>writes().length===4,'approval');assert.equal(writes()[3].payload.revisionId,'r2');await manage();pass('B05');
 await evaluate('window.confirm=()=>false');await click('Send follow-up');assert.equal(writes().length,4);pass('B06');
 await evaluate('window.confirm=()=>true');await evaluate(`(()=>{const b=${button('Send follow-up')};b.click();b.click()})()`);await wait(()=>writes().length===5,'send');await manage();assert(await evaluate(`!(${button('Send follow-up')})`));assert.equal(writes().length,5);pass('B07');
 await navigate();await manage();assert(await evaluate(`!(${button('Send follow-up')})`));assert.equal(writes().length,5);pass('B08');
 // Independent lifecycle fixture: no outstanding send reservation.
 row={...row,send_revision:null,approved:false,last_error:null};await navigate();await manage();await click('Pause');await wait(()=>writes().length===6,'pause');await manage();await click('Resume');await wait(()=>writes().length===7,'resume');await manage();pass('B09');
 row={...row,status:'replied'};await click('Refresh queues');await wait(()=>evaluate(`document.body.innerText.includes('No active follow-ups')`),'reply removed');await click('History');await click('View details');assert(await evaluate(`!(${button('Generate draft')})&&!(${button('Send follow-up')})`));assert.equal(writes().length,7);assert.deepEqual(unexpected,[]);pass('B10');
 row={...row,status:'due',actionable:false,send_revision:null,approved:false};
 await navigate();await manage();
 assert(await evaluate(`!(${button('Generate draft')})&&!(${button('Approve follow-up')})&&!!(${button('Cancel sequence')})`));
 row={...row,actionable:true,next_at:'2099-01-01T00:00:00Z'};
 await navigate();await manage();assert(await evaluate(`!!(${button('Generate draft')})`));
 assert(await evaluate("document.body.innerText.includes('Ready for review')"));
 assert.equal(writes().length,7);assert.deepEqual(unexpected,[]);pass('B11');
 row={...row,status:'paused',actionable:false,last_error:'Gmail rejected this follow-up.'};
 await navigate();await manage();
 assert(await evaluate(`document.body.innerText.includes('Gmail rejected')&&!!(${button('Resume')})&&!!(${button('Cancel sequence')})&&!(${button('Send follow-up')})`));
 assert.equal(writes().length,7);assert.deepEqual(unexpected,[]);pass('B12');
 console.log('FUP09 BROWSER FIXTURE ACCEPTANCE PASSED');
}finally{ws?.close();if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),sleep(5000)]);}server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:300});}
