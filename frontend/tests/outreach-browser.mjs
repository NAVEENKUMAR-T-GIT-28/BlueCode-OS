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
const profile=await mkdtemp(join(tmpdir(),'bc-out14-'));
const calls=[],unexpected=[]; let lose=true;
const rev='2026-01-01T00:00:00Z';
const row={id:'company',evaluation_id:'evaluation',company:'Fixture Company',mode:'full',contacts:[{id:'contact',name:'Fixture Contact',email:'contact@fixture.invalid'}]};
let record={id:'draft',status:'draft',company:row.company,prospects:{company:row.company,person:'Fixture Contact'},subject:'Fixture subject',body:'Fixture body',draft_provider:'ollama',outreach_replies:[],mail_messages:[],outreach_draft_revisions:[{id:'revision1',stage:0,revision:1,recipient:row.contacts[0].email}]};
const server=createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname.startsWith('/api/')){
 const path=u.pathname.slice(4),method=req.method; let body='';for await(const chunk of req)body+=chunk;
 const payload=body?JSON.parse(body):null; calls.push({path,method,payload,query:u.search});
 let data;
 if(method==='GET'&&path==='/auth/me')data={user:{id:'founder',startupId:'workspace',name:'Fixture Founder'},navigation:{onboardingComplete:true,setupComplete:true,startup:{}}};
 else if(method==='GET'&&path==='/decision-makers')data={items:[row],limit:25,total:1};
 else if(method==='GET'&&path==='/mail/auth/status')data={connected:true,configured:true};
 else if(method==='GET'&&path==='/outreach')data={outreach:[record],total:1};
 else if(method==='GET'&&path==='/outreach/draft'){await sleep(300);data={outreach:record};}
 else if(method==='POST'&&path==='/outreach/generate'){
 if(lose){lose=false;res.setHeader('X-BC-Fixture-Lost','1');res.setHeader('Content-Type','application/json');res.end('{}');return;}
 data={batchId:'batch',status:'completed',items:[{id:'draft',revisionId:'revision1',status:'draft'}]};
 }else if(method==='POST'&&path==='/outreach/revisions'){
 assert.equal(payload.revisionId,record.outreach_draft_revisions[0].id);
 if(payload.action==='edit'){record={...record,subject:payload.subject,body:payload.body,outreach_draft_revisions:[{...record.outreach_draft_revisions[0],id:'revision2',revision:2}]};data={ok:true};}
 else if(payload.action==='approve'){record={...record,status:'approved',approved_at:rev,outreach_draft_revisions:[{...record.outreach_draft_revisions[0],approved_at:rev}]};data={ok:true};}
 else if(payload.action==='enqueue'){assert.equal(payload.confirm,true);assert.equal(record.status,'approved');record={...record,mail_messages:[{id:'message',submission:'DELIVERY_UNKNOWN',created_at:rev,mail_observations:[]}]};data={message:record.mail_messages[0]};}
 else throw Error('Unexpected action');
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
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'},{urlPattern:origin+'/api/outreach/generate',requestStage:'Response'}]});
 // Rewrite only the API destination before application scripts run. No real API is contacted.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('bc-cookie-choice','essential-only');const originalFetch=window.fetch.bind(window);window.fetch=(input,init)=>{const u=new URL(typeof input==='string'?input:input.url,location.href);if(u.pathname.startsWith('/api/'))return originalFetch(location.origin+u.pathname+u.search,init);return originalFetch(input,init);};`});
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
 const button=name=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(name)})`;
 const ready=()=>wait(()=>evaluate(`!!document.querySelector('#prospect-conversation') && !!document.querySelector('select.input option[value="contact"]')`),'Outreach ready');
 async function navigate(){const previous=await evaluate('performance.timeOrigin');await send('Page.navigate',{url:origin+'/outreach'});await wait(async()=>{try{return await evaluate(`location.pathname==='/outreach' && performance.timeOrigin!==${previous}`);}catch{return false;}},'new document');await ready();}
 async function click(name){await wait(()=>evaluate(`!!(${button(name)})&&!(${button(name)}).disabled`),name);await evaluate(`${button(name)}.click()`);}
 const posts=()=>calls.filter(c=>c.method==='POST');
 const pass=n=>console.log('PASS OUT14 '+n);
 async function selectRecipient(){await evaluate(`(()=>{const e=document.querySelector('select.input');e.value='contact';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);}
 await navigate();assert.equal(posts().length,0);assert(await evaluate(`${button('Generate drafts')}.disabled`));pass('B01');
 await selectRecipient();await wait(()=>evaluate(`!${button('Generate drafts')}.disabled`),'generation enabled');
 await evaluate(`(()=>{const b=${button('Generate drafts')};b.click();b.click()})()`);
 await wait(()=>posts().length===1,'generation POST');await wait(()=>evaluate(`!!document.querySelector('[role="alert"]')&&!${button('Generate drafts')}.disabled`),'lost response');
 const first=posts()[0].payload;assert.match(first.requestKey,/^[0-9a-f-]{36}$/i);pass('B02');
 await navigate();assert.equal(posts().length,1);await selectRecipient();await click('Generate drafts');await wait(()=>evaluate(`location.search.includes('id=draft')`),'saved draft');assert.deepEqual(posts()[1].payload,first);pass('B03');
 await ready();await evaluate(`(()=>{const e=document.querySelector('#prospect-conversation input.input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Edited fixture');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
 assert(await evaluate(`${button('Approve revision 1')}.disabled`));await click('Save revision');await wait(()=>evaluate(`!!(${button('Approve revision 2')})`),'new revision');assert.equal(posts()[2].payload.subject,'Edited fixture');pass('B04');
 await click('Approve revision 2');await wait(()=>evaluate(`!!(${button('Send Email')})&&!(${button('Send Email')}).disabled`),'approved');assert.equal(posts().length,4);pass('B05');
 await evaluate('window.confirm=()=>false');await click('Send Email');assert.equal(posts().length,4);pass('B06');
 await evaluate('window.confirm=()=>true');await evaluate(`(()=>{const b=${button('Send Email')};b.click();b.click()})()`);await wait(()=>evaluate(`document.body.innerText.includes('Submission status is uncertain')`),'uncertain notice');assert(await evaluate(`!(${button('Send Email')})||(${button('Send Email')}).disabled`),'stale approval must not authorize send during refresh');await wait(()=>evaluate(`!!(${button('Send Email')})&&(${button('Send Email')}).disabled`),'uncertain blocked');assert.equal(posts().length,5);pass('B07');
 await navigate();assert(await evaluate(`${button('Send Email')}.disabled`));assert.equal(posts().length,5);assert.deepEqual(unexpected,[]);pass('B08');
 console.log('OUT14 BROWSER FIXTURE ACCEPTANCE PASSED');
}finally{ws?.close();if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),sleep(5000)]);}server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:300});}
