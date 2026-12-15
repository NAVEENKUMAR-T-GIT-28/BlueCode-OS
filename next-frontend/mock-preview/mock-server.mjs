import http from 'node:http';
import {seed} from './fixtures.mjs';
const mockDelayMs = Number(process.env.BLUECODE_MOCK_DELAY_MS ?? '900');
if (!Number.isInteger(mockDelayMs) || mockDelayMs < 0 || mockDelayMs > 10000) throw new Error('BLUECODE_MOCK_DELAY_MS must be an integer from 0 to 10000');
import {randomUUID} from 'node:crypto';
const now=new Date().toISOString(), end=new Date(Date.now()+15*86400000).toISOString();
const account={id:randomUUID(),startupId:randomUUID(),name:'Demo Founder',email:'founder@example.invalid',contactEmail:'founder@example.invalid',designation:'Founder',mobileNumber:'+919876543210'};
const startup={companyName:'Demo Workspace',industry:'Technology',companySize:'11-50',country:'India',website:'https://example.invalid',product:'Synthetic sales software',problemSolved:'Organize prospect research',bookingUrl:'https://example.invalid/booking',booking_url:'https://example.invalid/booking',setupComplete:true};
const preferences={campaignCompletion:true,subscriptionReminders:true};
const profiles=[{id:randomUUID(),name:'Demo Technology ICP',industries:['Technology'],roles:['Founder','CEO'],geography:'India',company_size:'11-50',pain_points:'Organize research',target_company_types:'privately held',objective:'Book qualified discovery conversations',exclusions:'',is_approved:true,status:'approved',updated_at:now,approved_at:now}];
const rows=Array.from({length:10},(_,i)=>({id:randomUUID(),icp_id:profiles[0].id,evaluation_id:randomUUID(),company:`Demo Company ${i+1}`,domain:`demo${i+1}.example.invalid`,industry:'Technology',location:'India',company_size:'11-50',company_type:'Privately Held',description:'Synthetic company for UI testing',exact_fit_score:i<1?75-i:null,score:i<1?75-i:null,priority:i<1?'High':null,mode:'icp_fit_only',current_revision:true,status:i<1?'qualified':'insufficient_data',reason:'Mock evidence only',contacts:[]}));
const facts=['industry','location','company_size','company_type','description'];
for(const r of rows){Object.assign(r,{icp_revision:now,evaluated_at:now,created_at:now,final_score:null,source:'Hunter',components:{},evidence:[],signals:[]});if(r.status==='insufficient_data'){for(const k of facts)r[k]=null;r.priority='Unscored';}}
const {outreach,followUps}=seed(rows,now);
const history=rows.map(r=>structuredClone(r)), records=new Map(rows.map(r=>[r.id,{evidence:null,version:now}])), recoveries=new Map();
const subscription={id:randomUUID(),plan_code:'trial',status:'trialing',started_at:now,ends_at:end,cancelled_at:null,cancel_at_period_end:false};
const {id:subscriptionId,...currentSubscription}=subscription;
const plans=[['trial','15-Day Free Trial',0,3,400,200,15],['starter','Starter',5000,1,200,100,null],['growth','Growth',10000,3,400,200,null],['pro','Pro',15000,10,800,400,null]].map(([code,name,price_inr,max_icps,max_prospects,n,duration_days])=>({code,name,price_inr,max_users:1,max_icps,max_prospects,max_qualified_leads:n,max_dm_searches:n,max_initial_emails:n,max_first_follow_ups:n,max_second_follow_ups:n,max_emails:n*3,duration_days}));
const usage={active:true,subscriptionId,periodStart:now,periodEnd:end,categories:Object.entries({dm:200,emails:600,first:200,initial:200,prospects:400,qualified:200,reply:600,second:200}).map(([category,limit])=>{const consumed=category==='prospects'?10:category==='qualified'||category==='dm'?7:category==='initial'||category==='emails'?4:0;return {category,limit,consumed,reserved:0,remaining:limit-consumed};})};
const pilot={total:10,booked:null,drafts:3,opened:0,queued:null,clicked:0,fitRate:100,neutral:0,replies:2,unknown:0,negative:1,positive:1,contacted:4,qualified:7,requested:null,submitted:4,decisionMakers:7};
let signedIn=true,complete=true; const jobs=new Map();
const server=http.createServer(async(req,res)=>{const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-BlueCode-Mock':'1'});res.end(JSON.stringify(data));};try{
if(req.headers.host!=='127.0.0.1:4199')return send(403,{message:'Loopback only'});
const u=new URL(req.url,'http://127.0.0.1:4199'),p=u.pathname.replace(/^\/api(?=\/)/,''),m=req.method;let b={};if(m!=='GET'){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>100000)return send(413,{message:'Too large'});}b=JSON.parse(raw||'{}');}
const ok=d=>send(200,d), fail=()=>send(501,{message:'Mock operation not implemented; no external action occurred'});
if(p==='/health')return ok({mock:true});
if(req.headers['x-bluecode-preview']!=='synthetic-only')return send(403,{message:'Preview header required'});
if(req.headers.origin && req.headers.origin!=='http://127.0.0.1:5172')return send(403,{message:'Preview origin required'});
// Mock-only latency; health and rejected preview requests remain immediate.
await new Promise(resolve => setTimeout(resolve, mockDelayMs));
if(res.destroyed)return;
if(m==='POST'&&['/auth/login','/auth/register'].includes(p)){signedIn=true;complete=p.endsWith('login');return ok({user:account});}
if(m==='POST'&&p==='/auth/logout'){signedIn=false;return ok({saved:true});}
if(!signedIn)return send(401,{message:'Mock sign-in required'});
const scoped=p.match(/^\/prospects\/([^/]+)\/(company-evidence|re-evaluate|intelligence)$/);
if(scoped){
 const row=rows.find(r=>r.id===scoped[1]),kind=scoped[2];
 const err=(status,code,error)=>send(status,{success:false,code,error,requestId:randomUUID()});
 if(!row)return err(404,'RESOURCE_NOT_FOUND','Record not found');
 const record=records.get(row.id);
 if(kind==='company-evidence'&&m==='GET')return ok(record);
 if(kind==='company-evidence'&&m==='PUT'){
  if(Object.keys(b).sort().join(',')!=='input,version'||!b.input||typeof b.input!=='object'||Array.isArray(b.input))return err(400,'VALIDATION_ERROR','Invalid evidence request');
  if(b.version!==record.version)return err(409,'RESOURCE_CONFLICT','Company changed. Reload evidence before saving.');
  const input=b.input,fields={};let url;
  try{url=new URL(input.sourceUrl);if(url.protocol!=='https:'||url.username||url.password||url.href.length>2048)throw Error();for(const [k,v] of Object.entries(input)){if(k==='sourceUrl')continue;if(!facts.includes(k))throw Error();if(v==null)continue;if(typeof v!=='string'||v.includes('\0')||v.trim().length>(k==='description'?1200:200))throw Error();if(v.trim())fields[k]=v.trim();}if(!Object.keys(fields).length)throw Error();}catch{return err(400,'VALIDATION_ERROR','Invalid company evidence');}
  const suppliedAt=new Date(Math.max(Date.now(),Date.parse(record.version)+1)).toISOString();const next={version:suppliedAt,evidence:{fields,sourceUrl:url.href,suppliedBy:account.id,suppliedAt,status:'founder_supplied_unverified'}};records.set(row.id,next);return ok(next);
 }
 if(kind==='re-evaluate'&&m==='POST'){
  const profile=profiles.find(r=>r.id===b.icpId),key=JSON.stringify([row.id,b.icpId,b.previousId,b.suppliedAt,b.revision]);
  if(Object.keys(b).sort().join(',')!=='icpId,previousId,revision,suppliedAt')return err(400,'VALIDATION_ERROR','Invalid recovery request');
  if(recoveries.has(key))return ok(recoveries.get(key));
  if(row.status!=='insufficient_data'||row.evaluation_id!==b.previousId||row.icp_id!==b.icpId||!profile?.is_approved||profile.approved_at!==b.revision||profile.updated_at!==b.revision||!record.evidence||record.evidence.suppliedAt!==b.suppliedAt||!facts.every(k=>row[k]||record.evidence.fields[k]))return err(409,'RESOURCE_CONFLICT','Check approved ICP and saved company facts.');
  const next={...row,...Object.fromEntries(facts.map(k=>[k,row[k]||record.evidence.fields[k]])),previous_evaluation_id:row.evaluation_id,evaluation_id:randomUUID(),icp_revision:b.revision,evaluated_at:new Date().toISOString(),source:'Founder supplied (unverified)',founder_source_url:record.evidence.sourceUrl,status:'qualified',exact_fit_score:80,final_score:null,priority:'High',reason:'Synthetic fixture outcome; no AI executed',components:{industry:100,geography:100,size:100,type:100,relevance:0}};
  history.unshift(structuredClone(next));Object.assign(row,next);const result={evaluationId:next.evaluation_id,status:next.status};recoveries.set(key,result);return ok(result);
 }
 if(kind==='intelligence'&&m==='GET'){const items=history.filter(r=>r.id===row.id&&(!u.searchParams.get('icpId')||r.icp_id===u.searchParams.get('icpId'))),page=Number(u.searchParams.get('page')||1),limit=Number(u.searchParams.get('limit')||25);if(!Number.isInteger(page)||page<1||!Number.isInteger(limit)||limit<1||limit>100)return err(400,'VALIDATION_ERROR','Invalid page');if(!items.length)return err(404,'RESOURCE_NOT_FOUND','Record not found');return ok({items:items.slice((page-1)*limit,page*limit),total:items.length,page,limit,latestJob:null});}
 return fail();
}
if(m==='GET'){
const q=(u.searchParams.get('q')||'').toLowerCase(),limit=Math.min(100,Math.max(1,Number(u.searchParams.get('limit'))||25)),offset=Number(u.searchParams.get('offset'))||((Number(u.searchParams.get('page'))||1)-1)*limit;
const page=a=>({items:a.slice(offset,offset+limit),total:a.length,limit});
const filtered=rows.filter(r=>(!q||r.company.toLowerCase().includes(q))&&(!u.searchParams.get('icpId')||r.icp_id===u.searchParams.get('icpId')));
const reads={'/auth/me':{user:account,navigation:{onboardingComplete:complete,fitOfferingError:null,bookingUrl:startup.bookingUrl,startup}},'/startup':{startup,account,setupComplete:complete,bookingUrl:startup.bookingUrl,documents:[]},'/settings':{startup,account,bookingUrl:startup.bookingUrl,notificationPreferences:preferences,setupComplete:complete,subscription:currentSubscription},'/icp':u.searchParams.get('view')==='founder'?{icp:profiles.at(-1),startup:{product:startup.product,website:startup.website,geography:'India',problemSolved:startup.problemSolved},documents:[]}:{icp:profiles.at(-1)},'/icp/profiles':{items:profiles,discovery:Object.fromEntries(profiles.map(r=>[r.id,{headcount:[r.company_size],descriptionRequired:true}]))},'/subscriptions/current':{active:true,subscription:currentSubscription,trialEligible:false,trialOfferDismissed:false},'/subscriptions/plans':{plans},'/subscriptions/history':{items:Number(u.searchParams.get('page')||1)===1?[subscription]:[],page:Number(u.searchParams.get('page')||1),hasMore:false},'/subscriptions/usage':usage,'/ready':{success:true,status:'ready',ready:true,localProviders:{hunter:'disabled',ai:'disabled',gmail:'disabled'}},'/mail/auth/status':{configured:true,connected:true,status:'connected',email:'founder@example.invalid'},'/outreach':{outreach:outreach.filter(r=>!u.searchParams.get('prospect_id')||r.prospect_id===u.searchParams.get('prospect_id')).slice(offset,offset+limit),total:outreach.filter(r=>!u.searchParams.get('prospect_id')||r.prospect_id===u.searchParams.get('prospect_id')).length},'/follow-ups':{followUps:followUps.slice(offset,offset+limit),total:followUps.length},'/follow-ups/automation/status':{enabled:false,delays:{first:3,second:7},first:0},'/dashboard':{counts:{total:10,highFit:7,qualified:7,followUpsDue:1,contactedStage:4},priorityProspects:rows.slice(0,3),activities:[{id:1,title:"ICP approved",detail:"Your approved ICP is now in use.",created_at:now}],messages:{accepted:4,failed:0,uncertain:0,pending:0},usage,subscription:{plan_code:subscription.plan_code,status:subscription.status,ends_at:end},pilot},'/reports':{eligibility:{pilotReportReady:true,monthlyReportReady:true},period:{from:now,to:end},summary:{total:10,qualified:7,decisionMakers:7,drafts:3,queued:0,replies:2,positive:1,neutral:0,negative:1,submitted:4,contacted:4,opened:0,clicked:0,fitRate:100},quota:{},usage:{}},'/pipeline':{data:filtered.slice(offset,offset+limit).map(r=>({...r,stage:outreach.find(o=>o.prospect_id===r.id)?.replyIntent==='Positive'?'Interested':outreach.find(o=>o.prospect_id===r.id)?.replyIntent==='Negative'?'Not interested':outreach.find(o=>o.prospect_id===r.id)?.sent_at?'Contacted':'Ready to contact'})),pagination:{total:filtered.length},summary:{positiveReplies:1,bookingLinksSent:0,followUpsNeeded:1,stages:{'Ready to contact':6,Contacted:2,Interested:1,'Booking link sent':0,'Not interested':1}}}};
if(p==='/subscriptions/history'&&(!Number.isSafeInteger(Number(u.searchParams.get('page')??1))||Number(u.searchParams.get('page')??1)<1||Number(u.searchParams.get('page')??1)>10000))return send(400,{message:'Invalid page'});
if(Object.hasOwn(reads,p))return ok(reads[p]);
if(p==='/prospects')return ok(page(filtered));if(p==='/leads')return ok(page(filtered.filter(r=>r.status==='qualified')));if(p==='/decision-makers')return ok(page(filtered.filter(r=>r.status==='qualified')));
if(p.startsWith('/outreach/')){const record=outreach.find(r=>r.id===p.split('/')[2]);return record?ok({outreach:record}):send(404,{message:'Unknown conversation'});}
const match=p.match(/^\/prospects\/([^/]+)\/(intelligence|decision-makers)$/);if(match)return ok(page(filtered.filter(r=>r.id===match[1])));
if(p.startsWith('/prospects/discovery-jobs/'))return jobs.has(p.split('/').pop())?ok(jobs.get(p.split('/').pop())):send(404,{message:'Unknown mock job'});
return send(404,{message:`Unimplemented mock GET ${p}`});}
if(m==='PATCH'&&['/startup','/settings'].includes(p)){Object.assign(startup,b.startup);Object.assign(account,b.account);Object.assign(preferences,b.notificationPreferences);return ok({saved:true});}
if(m==='POST'&&p==='/onboarding/complete'){complete=true;return ok({completedAt:new Date().toISOString()});}
const ic=p.match(/^\/icp(?:\/profiles(?:\/([^/]+))?)?(\/approve)?$/);if(ic){let row=ic[1]?profiles.find(r=>r.id===ic[1]):profiles[0];if(ic[2]||p==='/icp/approve'){if(!row)return send(404,{message:'Profile not found'});if(b.updated_at!==row.updated_at)return send(409,{message:'Stale revision'});row.is_approved=true;row.status='approved';row.approved_at=row.updated_at;return ok({icp:row});}if(m==='POST'&&p==='/icp/profiles'){row={id:randomUUID()};profiles.push(row);}if(row&&['POST','PUT'].includes(m)){if(ic[1]&&b.updated_at!==row.updated_at)return send(409,{message:'Stale revision'});Object.assign(row,b.criteria||b,{updated_at:new Date().toISOString(),is_approved:false,status:'draft',approved_at:null});return ok({icp:row});}}
return fail();
}catch(e){send(400,{message:'Invalid mock request'});}});
server.listen(4199,'127.0.0.1',()=>console.log('MOCK ONLY http://127.0.0.1:4199'));
