// Offline browser contract test. Run after npm run build; no backend is started.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdtemp,rm,readdir,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
const chrome=process.env.BC_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const dist=resolve('dist'); await readFile(join(dist,'index.html'));
const profile=await mkdtemp(join(tmpdir(),'bc-trk06-'));
const calls=[],unexpected=[];
let readyReport=false;
const server=createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname.startsWith('/api/')){
 const path=u.pathname.slice(4),method=req.method;calls.push({path,method,query:u.search});
 let data;
 if(method!=='GET'){unexpected.push(method+' '+path);res.writeHead(405);res.end('{}');return;}
 if(path==='/auth/me')data={user:{id:'founder',startupId:'workspace',name:'Fixture Founder'},navigation:{onboardingComplete:true,setupComplete:true,startup:{companyName:'Fixture Startup'}}};
 else if(path==='/ready')data={localProviders:{delivery:'blocked',hunter:'used',ollama:'available'}};
 else if(path==='/settings'||path==='/startup')data={subscription:{plan_code:'trial',status:'trialing'},account:{name:'Fixture Founder',email:'founder@example.invalid'},startup:{product:'x'.repeat(599),problemSolved:'y'},bookingUrl:'https://example.invalid/meeting'};
 else if(path==='/mail/auth/status')data={mode:'GMAIL_API',configured:true,connected:false};
 else if(path==='/subscriptions/plans')data={plans:[]};
 else if(path==='/subscriptions/history')data={items:[],hasMore:false};
 else if(path==='/subscriptions/usage')data={categories:[],active:false};
 else if(path==='/icp')data={startup:{product:'Fixture offering'}};
 else if(path==='/icp/profiles')data={items:[{id:'profile',name:'Saved profile',industries:['Software'],roles:['CEO'],company_size:'11-50',geography:'India',pain_points:'Fixture problem'}]};
 else if(path==='/subscriptions/current')data={trialEligible:false};
 else if(path==='/dashboard'&&u.searchParams.get('view')==='actions')data={active:true,counts:{qualified:0,followUpsDue:0},stages:{Interested:0,'Ready to contact':0}};
 else if(path==='/dashboard')data={counts:{total:0,qualified:0,highFit:null,contactedStage:0,followUpsDue:0},messages:{accepted:0,failed:0,uncertain:0,pending:0},usage:{categories:[]},priorityProspects:[{id:'b',company:'Fixture Lower',score:91},{id:'a',company:'Fixture Higher',score:99}],activities:[]};
 else if(path==='/pipeline')data={data:[],pagination:{total:0},summary:{positiveReplies:7,bookingLinksSent:2,meetingsBooked:99,followUpsNeeded:0,stages:{}}};
 else if(path==='/reports')data=u.searchParams.get('type')==='pilot'&&readyReport?{eligibility:{pilotReportReady:true},period:{from:'2026-01-01T00:00:00Z',to:'2026-01-16T00:00:00Z'},summary:{total:0,qualified:0,replies:0,booked:99,drafts:null,fitRate:null}}:{eligibility:{pilotReportReady:false,monthlyReportReady:false,monthlyReason:'Verified completed paid cycle required.'}};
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
 const {request,requestId}=m.params;const u=new URL(request.url);
 if(u.origin===origin)void send('Fetch.continueRequest',{requestId}).catch(()=>{});

 else{unexpected.push('External '+u.origin);void send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'}).catch(()=>{});}
 }};
 await send('Page.enable');await send('Runtime.enable');await send('Fetch.enable',{patterns:[{urlPattern:'*'}]});
 // Rewrite only the API destination before application scripts run. No real API is contacted.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('bc-cookie-choice','essential-only');const originalFetch=window.fetch.bind(window);window.fetch=(input,init)=>{const u=new URL(typeof input==='string'?input:input.url,location.href);if(u.pathname.startsWith('/api/'))return originalFetch(location.origin+u.pathname+u.search,init);return originalFetch(input,init);};`});
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;}
 const button=name=>`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(name)})`;
 async function navigate(path){const previous=await evaluate('performance.timeOrigin');await send('Page.navigate',{url:origin+path});await wait(async()=>{try{return await evaluate(`location.pathname===${JSON.stringify(path.split('?')[0])} && performance.timeOrigin!==${previous}`);}catch{return false;}},'new document');}
 async function text(value){await wait(()=>evaluate(`document.body.innerText.includes(${JSON.stringify(value)})`),value);}
 async function click(name){await wait(()=>evaluate(`!!(${button(name)})&&!(${button(name)}).disabled`),name);await evaluate(`${button(name)}.click()`);}
 const pass=n=>console.log('PASS TRK06C '+n);
 await navigate('/oauth/gmail/callback?error=access_denied');await text('Start the Gmail connection again from this browser.');
 assert.equal(await evaluate('location.search'),'');
 assert(!calls.some(c=>c.path==='/mail/auth/callback'));pass('Gmail callback rejects missing session state without exchange');
 await navigate('/startup-setup');await text('601/600');
 await navigate('/settings');await text('601/600');await text('Connect Gmail');await text('Free Trial · trialing');
 assert.equal(await evaluate("document.querySelector('#problemSolved').value"),'y');
 assert(!calls.some(c=>c.path==='/mail/auth/connect'));
 await evaluate("(()=>{const field=document.querySelector('#problemSolved');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'yy');field.dispatchEvent(new Event('input',{bubbles:true}))})()");
 await click('Save settings');await wait(()=>evaluate("document.querySelector('[role=alert]')?.innerText.includes('600 characters')"),'oversize offering rejected locally');
 await navigate('/icp-builder');await text('Who should your team focus on?');
 await navigate('/icp-review?profile=profile');await text('Fixture offering');
 await navigate('/booking-setup');await text('Let interested prospects book a conversation.');
 await navigate('/plans-pricing');await text('Subscription history');await text('Paid checkout is not available yet.');
 assert(calls.every(c=>c.method==='GET'));pass('profile, Gmail, ICP, booking and subscription pages');
 await navigate('/dashboard');await text('Fixture Higher');
 assert.deepEqual(await evaluate(`[...document.querySelectorAll('.stat-value')].map(e=>e.textContent)`),['0','Unavailable','0','0']);
 assert.deepEqual(await evaluate(`[...document.querySelectorAll('.priority-copy strong')].map(e=>e.textContent)`),['Fixture Higher','Fixture Lower']);pass('B01 dashboard evidence');
 await navigate('/next-best-action');await text('Review saved companies and their ICP fit evidence');
 assert.equal(await evaluate("document.querySelector('.nba-daily-recommendation a')?.pathname"),'/prospects');
 assert.equal(await evaluate("document.body.innerText.includes('prototype data')"),false);
 assert(calls.some(c=>c.path==='/dashboard'&&c.query==='?view=actions'));
 pass('workspace actions use dashboard counts');
 await navigate('/pipeline?filter=booked');await wait(()=>calls.some(c=>c.path==='/pipeline'&&c.query.includes('filter=booked')),'booked filter');
 await wait(()=>evaluate(`[...document.querySelectorAll('.meeting-metric-value')].map(e=>e.textContent).join(',')==='7,2,Unavailable,0'`),'workspace metrics');await text('Submitted messages matching the current booking URL; older links may be missing');pass('B02 pipeline evidence');
 await navigate('/reports');await text('Available after a recorded');assert(await evaluate(`${button('Report Locked')}.disabled`));assert.equal(await evaluate(`!!document.querySelector('.report-document')`),false);pass('B03 locked pilot');
 await click('Monthly Client Report');await text('Verified completed paid cycle required.');assert(await evaluate(`${button('Report Locked')}.disabled`));pass('B04 locked monthly');
 readyReport=true;await click('Free 15-Day Pilot');await text('2026-01-01 – 2026-01-16 (UTC)');await text('Unavailable');assert(await evaluate(`!${button('Download Report')}.disabled`));pass('B05 eligible pilot');
 // Exercise the real raster export, including a deterministic first-attempt failure.
 const downloads=join(profile,'downloads');
 await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
 await evaluate(`window.__originalCanvasExport=HTMLCanvasElement.prototype.toDataURL;HTMLCanvasElement.prototype.toDataURL=function(){throw Error('Synthetic export failure')};true`);
 await click('Download Report');await text('The report could not be downloaded. Please try again.');
 assert.equal(await evaluate(`document.querySelectorAll('.report-pdf-export').length`),0);
 assert(await evaluate(`!${button('Download Report')}.disabled`));
 await evaluate(`HTMLCanvasElement.prototype.toDataURL=window.__originalCanvasExport;delete window.__originalCanvasExport;true`);
 assert.deepEqual(await readdir(downloads).catch(e=>{if(e.code==='ENOENT')return [];throw e;}),[]);
 console.log('PASS TRK06D B06 export failure and recovery');
 await click('Download Report');
 const filename='BlueCode-OS-pilot-2026-01-01-2026-01-16-report.pdf';
 const pdf=await wait(async()=>{try{const bytes=await readFile(join(downloads,filename));return bytes.toString('latin1').trimEnd().endsWith('%%EOF')?bytes:null;}catch(e){if(e.code==='ENOENT')return null;throw e;}},'completed PDF',90000);
 assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
 const pages=[...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length;
 assert(pages>=2,'Expected multiple PDF pages');
 await wait(()=>evaluate(`!${button('Download Report')}.disabled && !document.querySelector('.report-pdf-export')`),'export cleanup');
 assert.deepEqual(await readdir(downloads),[filename]);
 assert.equal(await evaluate(`!!document.querySelector('[role="alert"].file-error')`),false);
 console.log('PASS TRK06D B07 actual PDF, UTC filename, '+pages+' pages and cleanup');
 assert.deepEqual(unexpected,[]);assert(calls.every(c=>c.method==='GET'));
 if(process.env.BC_PDF_EVIDENCE){await copyFile(join(downloads,filename),resolve(process.env.BC_PDF_EVIDENCE), (await import('node:fs')).constants.COPYFILE_EXCL);console.log('Synthetic PDF evidence saved for visual inspection');}
 console.log('TRK06 BROWSER FIXTURE ACCEPTANCE PASSED');
}finally{ws?.close();if(child&&child.exitCode===null){child.kill();await Promise.race([new Promise(r=>child.once('exit',r)),sleep(5000)]);}server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:300});}
