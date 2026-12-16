"use client";
import WorkspaceSkeleton from "../../shared/components/ui/WorkspaceSkeleton.jsx";
import { LoadingState } from "../../shared/components/ui/AsyncStates.jsx";
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {usePathname,useRouter,useSearchParams} from 'next/navigation';
import {ArrowRight,Building2,Check,LoaderCircle,Mail,Search,SlidersHorizontal,Target,Users} from 'lucide-react';
import {Button,EmptyState,PageHeader,Pill,StatCard} from '../../shared/components/ui/UI.jsx';
import {useDiscoveryRead as useFounderRead,write} from './discovery-api.js';
import {useAuth} from '../auth/AuthProvider.jsx';
import {liveApiEnabled} from '../../config/passive.js';
import {companyFitFields,discoveryProfiles,submitSearch,searchQuantity,mappingPause,retireMappingPause,resultPath,canChoosePrimary,canPrepareOutreach,choosePrimary,qualificationHref} from './discoveryProfiles.mjs';
import {api} from '../../shared/api/client.js';
import {factLabels,evidenceForm,evidencePayload,recoveryPayload} from './evidenceContract.mjs';
import {fitOffering} from '../../shared/validation/profileFields.js';


import {evaluationNotice} from './evidenceContract.mjs';
import {sampleEvidence} from '../demo.mjs';
const localLive=liveApiEnabled;
const running=j=>['queued','discovering','qualifying','finding_contacts'].includes(j?.status);
const titles={prospects:'Prospects',leads:'Leads','decision-makers':'Decision Makers',history:'Qualification history'};
const descriptions={
 prospects:'Find companies against a current, approved ICP. Your saved results remain available without starting a new search.',
 leads:'Review qualified companies ranked by their explainable fit with the approved ICP.',
 'decision-makers':'Review qualified contacts associated with the companies and ICP roles that surfaced them.',
 history:'Review saved qualification results and the evidence captured for each ICP revision.'
};
const date=value=>value?new Date(value).toLocaleDateString(): 'Date unavailable';
const priorityTone=value=>({Hot:'hot',High:'high',Medium:'medium',Low:'low'})[value]??'neutral';
const scoreClass=value=>value>=90?'lead-score-hot':value>=70?'lead-score-high':value>=50?'lead-score-medium':'lead-score-low';

function RequestNotice({request,label}){
 if(request.error)return <div className="discovery-notice is-error" role="alert"><div><strong>{label} could not be loaded</strong><p>{request.error.message}</p></div><Button variant="secondary" onClick={request.retry}>Try again</Button></div>;
 if(request.loading)return <LoadingState label={`Loading ${label.toLowerCase()}`} variant="compact"/>;
 return null;
}

function JobProgress({initial,onChange,limit}){
 const [job,setJob]=useState(initial),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const onChangeRef=useRef(onChange);onChangeRef.current=onChange;
 useEffect(()=>{
  if(!liveApiEnabled||!running(job))return;
  let active=true;
  const timer=setTimeout(async()=>{
   try{const next=await api('/prospects/discovery-jobs/'+job.jobId);if(!active)return;setJob(next);if(!running(next)||next.discovered!==job.discovered||next.evaluated!==job.evaluated)onChangeRef.current(next);}
   catch(e){if(active)setError(e.message);}
  },3000);
  return()=>{active=false;clearTimeout(timer);};
 },[job,retry]);
 async function cancel(){if(!liveApiEnabled)return;try{const next=await write('/prospects/discovery-jobs/'+job.jobId+'/cancel','POST',{});setJob(next);onChangeRef.current(next);}catch(e){setError(e.message);}}
 const {maximum,capped}=searchQuantity(job,job.searchLimit??limit);
 const status=job.status.replaceAll('_',' ');
 return <section className="panel discovery-job" aria-live="polite">
  <div className="discovery-job-heading"><div><span className="eyebrow">PROSPECT SEARCH</span><h2>Search progress</h2></div><Pill tone={running(job)?'high':job.status==='completed'?'high':'neutral'}>{status}</Pill></div>
  <div className="discovery-job-meta"><span>ICP revision {date(job.revision)}</span><span>Up to {maximum} prospects</span>
   {capped&&<span>Internal reservation ceiling {job.effectiveCount}</span>}</div>
  <progress max={Math.max(1,maximum)} value={job.discovered} aria-label="Companies found"/>
  <div className="discovery-job-counts"><span><strong>{job.discovered}</strong> found</span><span><strong>{job.evaluated}</strong> evaluated</span><span><strong>{job.qualified}</strong> qualified</span><span><strong>{job.searched}</strong> contact searches</span></div>
  {job.reason&&<p className="discovery-job-reason">{job.reason==='UNMAPPED_CRITERIA'
    ? 'This earlier search stopped during filter validation, before contacting Hunter. Check the current ICP guidance above.'
    :job.reason==='UNSUPPORTED_INDUSTRY'?'Choose industries from the Hunter industry catalog, then approve the updated ICP.'
    :job.reason==='DM_COST_UNVERIFIED'?'Companies saved. Paid decision-maker lookups require separate approval and verified pricing.'
    :job.reason==='REVIEW_RESULTS'?'Review saved companies. Some results have insufficient evidence for qualification or contacts.'
    :job.reason==='LOCAL_APPROVAL_REQUIRED'?'Another provider request requires approval.'
    :job.reason==='PROVIDER_REJECTED'&&localLive?'Hunter rejected this request. Check filters, API access and rate limits before authorizing another search.'
    :job.reason==='PROVIDER_REJECTED'&&running(job)?'Provider rate limit reached. Waiting to retry.'
    :job.reason.includes(' ')?job.reason:job.reason.replaceAll('_',' ').toLowerCase()}</p>}
  {error&&<p className="discovery-inline-error" role="alert">{error} <button type="button" onClick={()=>{setError('');setRetry(n=>n+1);}}>Retry progress</button></p>}
  {(running(job)||job.status==='paused')&&<div className="discovery-job-actions"> {localLive&&running(job)&&<Button variant="secondary" onClick={async()=>{
    try{setError('');setJob(await write('/prospects/discovery-jobs/'+job.jobId+'/resume','POST',{}));}
    catch(e){setError(e.message);}
   }}>Resume worker</Button>}<Button variant="secondary" disabled={!liveApiEnabled} onClick={cancel}>Cancel remaining work</Button></div>}
 </section>;
}

function PageFilters({choices,icpId,setParams,q,setQ,setPage,profilesPending,children}){
 return <section className="discovery-controls" aria-label="Filter saved results">
  <label className="filter-control"><Target size={16} aria-hidden="true"/><select aria-label="Filter by ICP" disabled={profilesPending} aria-busy={profilesPending} className={profilesPending?"discovery-select-pending":undefined} value={icpId} onChange={e=>{setParams(e.target.value?{icpId:e.target.value}:{});setPage(1);}}>
   <option value="">All saved ICPs</option>{profilesPending&&icpId&&<option value={icpId}>Loading ICP…</option>}{choices.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}
  </select></label>
  <label className="search-box"><Search size={16} aria-hidden="true"/><input aria-label="Search saved companies or domains" placeholder="Search companies or domains" maxLength={200} value={q} onChange={e=>{setQ(e.target.value);setPage(1);}}/></label>
  {children}
 </section>;
}

function ResultPagination({page,limit,total,onPage,unit="results"}){
 return <nav className="table-footer discovery-pagination" aria-label="Result pages">
  <span>{total&&(page-1)*limit<total?`Showing ${(page-1)*limit+1}–${Math.min(page*limit,total)} of ${total} ${unit}`:'No results'}</span>
  <div><Button variant="secondary" disabled={page<=1} onClick={()=>onPage(page-1)}>Previous</Button><span>Page {page} of {Math.max(1,Math.ceil(total/limit))}</span><Button variant="secondary" disabled={page*limit>=total} onClick={()=>onPage(page+1)}>Next</Button></div>
 </nav>;
}

function FounderEvidence({row,profile,onRefresh}){
 const auth=useAuth(),fixture=!liveApiEnabled&&typeof auth.discoveryAction==='function';
 const [record,setRecord]=useState(null),[form,setForm]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false),[conflict,setConflict]=useState(false),[attempt,setAttempt]=useState(null),[outcome,setOutcome]=useState('');
 const lock=useRef(false),path='/prospects/'+encodeURIComponent(row.id)+'/company-evidence';
 async function run(fn){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}}
 const readSaved=()=>fixture?auth.read(path):api(path+(row.icp_id?'?icpId='+encodeURIComponent(row.icp_id):''));
 function load(){return run(async()=>{
   const next=await readSaved();setRecord(next);if(!editing)setForm(evidenceForm(next));setConflict(false);
   if(!fixture&&(next.fit?.id!==row.evaluation_id||next.fit?.status!==row.status))onRefresh?.();
 });}
 function save(){return run(async()=>{try{
   const next=await (fixture?auth.discoveryAction('evidence',row,{version:record.version,form}):write(path,'PUT',evidencePayload(record.version,form)));
   setRecord(next);setForm(evidenceForm(next));setEditing(false);setOutcome('');setAttempt(null);
   if(!fixture){setConflict(true);const saved=await readSaved();setRecord(saved);setConflict(false);onRefresh?.();}
 }catch(e){if(e.status===409)setConflict(true);throw e;}});}
 const recovery=recoveryPayload(row,profile,record);
 const reason=evaluationNotice(row,profile,record);
 function evaluate(){if(!liveApiEnabled||fixture||attempt||reason||conflict)return;return run(async()=>{
   if(!recovery||editing||!window.confirm('Re-evaluate with this saved evidence? AI usage and qualification allowances apply.'))return;
   setAttempt(recovery);
   try{
    const result=await write('/prospects/'+encodeURIComponent(row.id)+'/re-evaluate','POST',recovery);
    if(!result?.evaluationId||typeof result.status!=='string')throw Error('Evaluation unconfirmed.');
    setOutcome(result.status);
   }catch(e){setError('Evaluation unconfirmed. Check saved status before retrying. '+e.message);}
   finally{
    setConflict(true);
    try{setRecord(await readSaved());setConflict(false);}finally{setAttempt(null);onRefresh?.();}
   }
 });}
 return <div className="discovery-evidence-content"><Button variant="secondary" disabled={busy} onClick={load}>{record?'Reload saved evidence':'View company evidence'}</Button>
 {(form.sourceUrl==='https://example.invalid/synthetic'||record?.evidence?.sourceUrl==='https://example.invalid/synthetic')&&<p role="status">Synthetic demo evidence · not verified company facts</p>}
 {busy&&<LoadingState label="Working with company evidence" variant="compact"/>}
 {record&&<><p>Founder-supplied evidence is unverified. Saving does not change qualification. Real provider observations take precedence. Controlled synthetic observations can be corrected using the synthetic source URL.</p>
 {!editing&&<><p>{record.evidence?'Saved evidence · '+date(record.evidence.suppliedAt):'No saved evidence'}</p>{Object.entries(evidenceForm(record)).filter(([,v])=>v).map(([k,v])=><p key={k}><strong>{factLabels[k]??'Source URL'}</strong> · {v}</p>)}<Button disabled={busy||!!attempt} onClick={()=>{setForm(evidenceForm(record));setEditing(true);}}> {record.evidence?'Edit evidence':'Add evidence'}</Button></>}
 {editing&&<><p>Unsaved draft. Leave unknown facts blank.</p>{localLive&&profile&&<Button disabled={busy} variant="secondary" onClick={()=>setForm(sampleEvidence(profile))}>Fill synthetic sample evidence</Button>}{Object.entries({...factLabels,sourceUrl:'HTTPS evidence URL'}).map(([key,label])=><label key={key} style={{display:'block'}}>{label}<input className="input" disabled={busy}  value={form[key]??''} maxLength={key==='sourceUrl'?2048:key==='description'?1200:200} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))}/></label>)}
 <Button disabled={busy||conflict} onClick={save}>Save company evidence</Button> <Button variant="secondary" disabled={busy} onClick={()=>{setEditing(false);setForm(evidenceForm(record));}}>Discard draft</Button>{conflict&&<p role="alert">Company changed. Reload saved evidence and review your retained draft before saving again.</p>}</>}
 {liveApiEnabled&&!fixture&&<>
 <p role="status">{editing?'Unsaved evidence':attempt?'Evaluation processing…':conflict?'Reload saved evidence to verify the current status.':reason||'Saved evidence awaiting evaluation.'}</p>
 <Button disabled={busy||editing||conflict||!!reason||!!attempt} onClick={evaluate}>Re-evaluate insufficient data</Button>
 {outcome&&<p role="status">Evaluation response: {outcome}. Review refreshed history.</p>}</>}</>}
 {error&&<p role="alert">{error}</p>}</div>;
}
function CompanyEvidence({row,editable=false,profile,onRefresh}){
 const auth=useAuth();
 const fields=companyFitFields(row);
 const missing=fields.filter(field=>!field.value);
 const held=row.status==='insufficient_data'&&row.mode==='icp_fit_only';
 return <details className="discovery-evidence">
  <summary>Evidence and score</summary><div className="discovery-evidence-content">
   {row.founder_source_url&&<p>Founder citation: {row.founder_source_url}</p>}<p>{row.source||'Source unavailable'} · Observed {date(row.observed_at??row.created_at)}</p>
   {fields.filter(field=>field.value).map(({label,value})=><p key={label}><strong>{label}</strong> · {value}</p>)}
   {!!missing.length&&<p>Missing from this observation: {missing.map(field=>field.label).join(', ')}.</p>}
   {held&&!!missing.length&&<p className="discovery-muted">Search filters alone cannot verify company details for ICP fit.</p>}
   {row.reason&&<p>{row.reason}</p>}
   {row.qualification_blocked_reason&&<p className="discovery-muted">{row.qualification_blocked_reason.replaceAll('_',' ').toLowerCase()}</p>}
   {Array.isArray(row.evidence)&&!!row.evidence.length&&<p>Evidence fields: {row.evidence.filter(v=>typeof v==='string').join(', ')}</p>}
   {!!Object.keys(row.components??{}).length&&<dl>{Object.entries(row.components).map(([name,value])=><div key={name}><dt>{name.replaceAll('_',' ')}</dt><dd>{value??'Unknown'}</dd></div>)}</dl>}
   {!!row.signals?.length&&row.signals.map((signal,index)=><p key={index}>{signal.type}: {signal.description} · confidence {signal.confidence??'unverified'}</p>)}
   <p className="discovery-muted">New trigger, signal and intent analysis is not included in ICP fit.</p>
   {editable&&(typeof auth.discoveryAction==='function'||liveApiEnabled)&&<FounderEvidence row={row} profile={profile} onRefresh={onRefresh}/>}
  </div>
 </details>;
}

function CompanyLink({row,icpId}){
 const href=qualificationHref(row.id,icpId);
 if(!href)return <span>{row.company||'Unnamed company'}</span>;
 return <Link className="discovery-company-link" aria-label={`View ${row.company||'company'} qualification`} title={`View ${row.company||'company'} qualification`} href={href}><span className="company-avatar"><Building2 size={17}/></span><span><strong>{row.company||'Unnamed company'}</strong><small>{row.domain||'Domain unavailable'}</small></span><ArrowRight size={16}/></Link>;
}

function ProspectTable({rows,icpId,history,onPrimary,busy}){
 return <div className="table-panel discovery-table-panel"><div className="table-scroll discovery-table-scroll" role="region" aria-label="Qualification results table" tabIndex={0}><table className="data-table discovery-table">
  <thead><tr><th scope="col">Company</th><th scope="col">ICP and status</th><th scope="col">Fit</th><th scope="col">Evidence</th><th scope="col">Decision makers</th></tr></thead>
  <tbody>{rows.map(row=><tr key={row.id+':'+row.icp_id}>
   <td>{history?<strong>{row.company||'Unnamed company'}</strong>:<CompanyLink row={row} icpId={icpId||row.icp_id}/>}</td>
   <td><div className="discovery-status"><strong>{row.icp_name||'Saved ICP'}</strong><Pill tone={priorityTone(row.priority)}>{row.status==='insufficient_data'?'Insufficient data':row.status??'Unscored'}</Pill></div><small>{row.mode==='icp_fit_only'?'Provisional ICP fit · ':''}{row.current_revision?'Current revision':'Historical revision'}{row.icp_revision?` · ${date(row.icp_revision)}`:''}</small></td>
   <td><div className="discovery-score"><strong>{row.exact_fit_score??'Unscored'}</strong><Pill tone={priorityTone(row.priority)}>{row.priority??'Unscored'}</Pill></div><small>Final score {row.final_score??'Not available'}</small></td>
   <td><CompanyEvidence row={row} editable={!history}/></td>
   <td>{(row.contacts??[]).length?<div className="discovery-contacts">{row.contacts.map(contact=><div className="discovery-contact" key={contact.id}><div><strong>{contact.name||'Name unavailable'}</strong><small>{contact.position||'Role unavailable'}</small></div>{contact.primary?<Pill tone="high">Primary</Pill>:<Button variant="secondary" disabled={history||busy||!liveApiEnabled||!canChoosePrimary(row,contact)} onClick={()=>onPrimary(contact,row)}>Make primary</Button>}{contact.email&&<a className="discovery-contact-email" href={`mailto:${contact.email}`}><Mail size={13}/>{contact.email}</a>}</div>)}</div>:<span className="discovery-muted">No eligible contacts yet</span>}</td>
  </tr>)}</tbody>
 </table></div></div>;
}

function ProspectCards({rows,total,profiles,onRefresh}){
 return <section className="bc-prospect-results" aria-label="Saved prospects">
  <div className="bc-prospect-heading"><div><h2>Saved prospects</h2><p>Company evidence and qualification against your ICP.</p></div><span className="result-count">{total??'Unknown'} matching results</span></div>
  {rows.map(row=><article className="bc-prospect-card" key={row.id+':'+row.icp_id}>
   <div className="bc-prospect-top"><span className="company-avatar"><Building2 size={20}/></span><div className="bc-prospect-name"><h3>{row.company||'Unnamed company'}</h3><p>{row.domain||'Domain unavailable'}</p></div><Pill tone="neutral">{row.status==='insufficient_data'?'Insufficient data':row.status?.replaceAll('_',' ')??'Status unavailable'}</Pill></div>
   <div className="bc-prospect-facts">{companyFitFields(row).filter(f=>f.label!=='Company description').map(f=><div key={f.label}><span>{f.label}</span><strong>{f.value??'Unknown'}</strong></div>)}</div>
   <div className="bc-prospect-fit"><div><span>{row.mode==='icp_fit_only'?'Provisional ICP fit':'ICP fit'}</span><strong>{row.exact_fit_score??'Unscored'}</strong></div><div><span>Final lead score</span><strong>{row.final_score??'Unavailable'}</strong></div><div><span>ICP</span><strong>{row.icp_name||'Saved ICP'}</strong><small>{row.current_revision===true?'Current revision':row.current_revision===false?'Historical revision':'Revision unavailable'}</small></div></div>
   <p className="bc-prospect-reason">{row.reason||""}</p>
   <CompanyEvidence row={row} editable profile={profiles?.find(p=>p.id===row.icp_id)} onRefresh={onRefresh}/>
   <div className="bc-prospect-footer"><span>{Array.isArray(row.contacts)?`${row.contacts.length} eligible contacts shown`:'Contact information unavailable'}</span>{qualificationHref(row.id,row.icp_id)&&<Link className="inline-link" href={qualificationHref(row.id,row.icp_id)}>Qualification history</Link>}{row.status==='qualified'&&row.current_revision===true&&row.icp_id&&<Link className="button button-secondary" href={'/leads?'+new URLSearchParams({icpId:row.icp_id})}>Review leads <ArrowRight size={15}/></Link>}</div>
  </article>)}
 </section>;
}

function LeadList({rows,icpId}){
 return <div className="panel discovery-lead-panel"><div className="panel-heading"><div><h2>Qualified lead queue</h2><p>Qualification status and fit are shown separately from buying intent.</p></div><span className="result-count">{rows.length} on this page</span></div>
  <div className="lead-list">{rows.map(row=>{
   const score=row.exact_fit_score, contacts=row.contacts??[];
   return <article className="bc-lead-card" key={row.id+':'+row.icp_id}>
    <div className="bc-lead-identity"><div className={`bc-lead-fit ${scoreClass(score)}`}><strong>{score??'—'}</strong><span>ICP FIT</span></div>
     <div className="bc-lead-copy"><h3>{row.company||'Unnamed company'}</h3><div className="bc-lead-tags"><Pill tone={priorityTone(row.priority)}>{row.priority??'Unscored'} fit</Pill><span className="bc-lead-qualification">{row.mode==='icp_fit_only'?'Provisionally qualified':'Qualified'}</span></div><p>{row.reason||'Qualification is based on the captured evidence and approved ICP revision.'}</p></div></div>
    <dl className="bc-lead-facts"><div><dt>Industry</dt><dd>{row.industry||'Unknown'}</dd></div><div><dt>Location</dt><dd>{row.location||'Unknown'}</dd></div><div><dt>ICP revision</dt><dd>{row.icp_name||'Approved ICP'} · {row.current_revision?'Current':'Historical'}</dd></div><div><dt>Eligible contacts</dt><dd>{contacts.length}</dd></div></dl>
    <div className="bc-lead-actions"><Link className="button button-primary" href={'/decision-makers?'+new URLSearchParams({icpId:row.icp_id,prospectId:row.id})}>View decision makers <ArrowRight size={15}/></Link></div>
    <div className="bc-lead-evidence"><CompanyEvidence row={row}/></div>
   </article>;
  })}</div>
  {!rows.length&&<EmptyState title="No qualified leads yet" detail="Qualified companies will appear here after you run a search from Prospects."/>}
 </div>;
}

function LookupSummary({result:lookupResult}){return <section className="panel" role="status" style={{padding:20,display:'grid',gap:12}}>
    <div><strong>Lookup completed</strong><p>{lookupResult.company} · {lookupResult.domain}</p></div>
    <div className="stats-grid three-stats discovery-stats">
     <StatCard label="Candidates returned" value={lookupResult.returned??'—'} icon={Users}/>
     <StatCard label="Eligible contacts saved" value={lookupResult.count??0} icon={Check}/>
     <StatCard label="Ranked candidates" value={lookupResult.diagnostics?.ranked??'—'} icon={Target}/>
    </div>
    {!lookupResult.count&&<div><strong>No eligible contact saved</strong><p>{lookupResult.returned===0?'Hunter returned no candidates.':lookupResult.diagnostics?'Review the candidate filtering results below.':'This is a saved lookup result. Candidate rejection details were not recorded.'}</p></div>}
    {Object.entries(lookupResult.diagnostics?.reasons??{}).map(([reason,count])=><p key={reason}>{({DOMAIN_MISMATCH:'Email belongs to a different domain',NOT_PERSONAL:'Not a personal email',MISSING_NAME:'Missing contact name',MISSING_ROLE:'Missing job title',ROLE_MISMATCH:'Job title does not exactly match an approved ICP role'})[reason]??reason}: {count}</p>)}
    {lookupResult.diagnostics?.rankingIssue&&<p>Ranking issue: {lookupResult.diagnostics.rankingIssue}</p>}
    {lookupResult.diagnostics?.ranked>0&&!lookupResult.count&&<p>Ranked candidates were not saved by the database. Exact persistence reason unavailable.</p>}
    <p className="source-note">Lookup completion does not establish email deliverability. No repeat lookup is started automatically.</p>
   </section>;}

function DecisionMakerGrid({rows,icpId,onPrimary,busy,renderLookup,lookupResult,profiles}){
 const auth=useAuth();
 if(!rows.length)return <div className="panel"><EmptyState title="No qualified companies" detail="Qualify a prospect before finding decision makers."/></div>;
 return <div style={{display:'grid',gap:16}}>{rows.map(row=>{
 const contacts=(row.contacts??[]).map(contact=>({row,contact}));
 const result=lookupResult?.evaluationId===row.evaluation_id?lookupResult:null;
 const roles=profiles?.find(p=>p.id===row.icp_id)?.roles??[];
 return <section className="panel" key={row.evaluation_id||row.id} style={{padding:20,display:'grid',gap:16}}>
 <div style={{display:'flex',alignItems:'center',gap:12}}><Building2 size={24}/><div><h3>{row.company||'Unnamed company'}</h3><p>{row.domain} · {row.industry||'Industry unknown'} · {row.location||'Location unknown'}</p></div><Pill tone="high">{row.exact_fit_score??'Unscored'} fit</Pill></div>
 <p><strong>Target roles:</strong> {roles.join(', ')||'Unavailable'}</p>
 <p><strong>Eligible contacts:</strong> {contacts.length} · Email verification is separate.</p>
 {renderLookup(row)}
 {result?<LookupSummary result={result}/>:!contacts.length&&<div className="discovery-notice"><strong>Why are there no contacts?</strong><p>No eligible contact is saved. Previous rejection details are unavailable in this list response.</p></div>}
  <div className="contact-grid discovery-contact-grid">{contacts.map(({row,contact})=><article className="contact-detail-card" key={`${row.evaluation_id}:${contact.id}`}>
  <div className="contact-card-top"><div className="contact-avatar large">{(contact.name||'?').split(/\s+/).map(part=>part[0]).join('').slice(0,2).toUpperCase()}</div><Pill tone={row.priority?priorityTone(row.priority):'neutral'}>{row.exact_fit_score??'Unscored'} fit</Pill></div>
  <h3>{contact.name||'Name unavailable'}</h3><p className="contact-role">{contact.position||'Role unavailable'}{contact.primary?' · Primary contact':''}</p>
  <div className="contact-company"><div className="company-avatar">{(row.company||'?').slice(0,1).toUpperCase()}</div><div><strong>{row.company||'Unnamed company'}</strong><span>{row.industry||'Industry unknown'} · {row.location||'Location unknown'}</span></div></div>
  {contact.email&&<div className="contact-email"><Mail size={15}/><a href={`mailto:${contact.email}`}>{contact.email}</a></div>}
  <div className="discovery-contact-meta"><span>{row.icp_name||'Approved ICP'}</span><span>{row.current_revision?'Current':'Historical'} revision</span></div>
  <div className="contact-card-actions">
   {canPrepareOutreach(row,contact)&&<Link className="button button-primary" href={'/outreach?'+new URLSearchParams({icpId:row.icp_id,prospectId:row.id,evaluationId:row.evaluation_id,contactId:contact.id})}>Prepare outreach</Link>}{!contact.primary&&row.evaluation_id&&<Button variant="secondary" disabled={busy||(!liveApiEnabled&&typeof auth.discoveryAction!=='function')||!canChoosePrimary(row,contact)} onClick={()=>onPrimary(contact,row)}>Make primary</Button>}{qualificationHref(row.id,icpId||row.icp_id)&&<Link className="button button-secondary button-full" href={qualificationHref(row.id,icpId||row.icp_id)}>View qualification <ArrowRight size={15}/></Link>}</div>
  <p className="source-note">Contact is shown for the role and company evidence on this qualification.</p>
 </article>)}</div>
 </section>;})}</div>;
}

export default function Discovery({view}){
 const params=useSearchParams();
 const id=params.get('prospectId')||'';
 const resolvedView=view==='prospects'&&id?'history':view;
 return <DiscoveryContent key={resolvedView+':'+id} view={resolvedView} id={id}/>;
}

function DiscoveryContent({view,id}){
 const prospects=view==='prospects',history=view==='history';
 const profiles=useFounderRead('/icp/profiles');
 const providers=useFounderRead(localLive&&(prospects||view==='decision-makers'||view==='leads')?'/ready':null);
 const {hunter,searchLimit}=providers.data?.localProviders??{};
 const usage=useFounderRead(prospects?'/subscriptions/usage':null);
 const remaining=usage.data?.categories?.find(category=>category.category==='prospects')?.remaining;
 const params=useSearchParams(),router=useRouter(),pathname=usePathname(),icpId=params.get('icpId')||'';
 const setParams=values=>{const query=new URLSearchParams(values).toString();router.replace(pathname+(query?'?'+query:''));};
 const [contactLimit,setContactLimit]=useState(1);
 const [lookupResult,setLookupResult]=useState(null);
 const [batchSize,setBatch]=useState(localLive?10:25),[page,setPage]=useState(1),[q,setQ]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[jobs,setJobs]=useState({});
 const auth=useAuth(),session=auth.data;
 const account=session?.user;
 const fitOfferingError=session?.navigation?.fitOfferingError;
 // A running API may predate the navigation warning. Read only the current
 // offering in that case, never substitute the latest ICP for the selected one.
 const context=useFounderRead(prospects&&localLive&&fitOfferingError===undefined?'/icp?view=founder':null);
 const offering=context.data?.startup&&fitOffering(context.data.startup);
 const offeringWarning=fitOfferingError??(offering?.error&&offering.count+'/600 · '+offering.error);
 const inFlight=useRef(false);
 const companyId=view==='decision-makers'&&params.get('prospectId');
 const path=history&&!id?null:resultPath({view,id,companyId,icpId,q,page});
 const list=useFounderRead(path),choices=discoveryProfiles(profiles.data?.items),approved=choices.filter(choice=>choice.searchable);
 const cached=jobs[icpId],job=running(cached)?cached:list.data?.latestJob??cached;
 const selectedIsApproved=approved.some(choice=>choice.id===icpId);
 const profile=profiles.data?.items?.find(item=>item.id===icpId);
 const guidance=profiles.data?.discovery?.[icpId];
 const profilesPending=profiles.loading&&!profiles.data&&!profiles.error;
 const allowancePending=usage.loading&&!usage.data&&!usage.error;
 const disabled=!liveApiEnabled||profilesPending||allowancePending||!!profiles.error||!!usage.error||!!offeringWarning||!!guidance?.error||(localLive&&hunter!=='ready')||busy||!selectedIsApproved||!remaining||running(job)||list.loading||!!list.error;
 const rows=(Array.isArray(list.data?.items)?list.data.items:[]).map(row=>({...row,icp_name:profiles.data?.items?.find(profile=>profile.id===row.icp_id)?.name??'Saved ICP'}));
 function refresh(next){setJobs(previous=>({...previous,[next.icpId]:{...next,searchLimit:next.searchLimit??(previous[next.icpId]?.jobId===next.jobId?previous[next.icpId]?.searchLimit:undefined)}}));list.retry();usage.retry();}
 async function startSearch(){
  if(inFlight.current||disabled)return;
  inFlight.current=true;setBusy(true);setError('');
  try{
   if(localLive)await retireMappingPause(job,profile,
     jobId=>api('/prospects/discovery-jobs/'+jobId),
     jobId=>write('/prospects/discovery-jobs/'+jobId+'/cancel','POST',{}));
   const next=await submitSearch(account,profile,batchSize,payload=>write('/prospects/discover','POST',payload));
   setPage(1);refresh(next);if(localLive)providers.retry();
  }
  catch(e){setError(e.message);list.retry();}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function makePrimary(contact,row){if((!liveApiEnabled&&typeof auth.discoveryAction!=='function')||inFlight.current||!canChoosePrimary(row,contact))return;inFlight.current=true;setBusy(true);setError('');try{if(typeof auth.discoveryAction==='function')await auth.discoveryAction('primary',row,contact);else await choosePrimary(row,contact,write);await list.retry();}catch(e){setError(e.message);}finally{inFlight.current=false;setBusy(false);}}
 function renderLookup(r){
 if(!localLive||!r.current_revision||!r.evaluation_id||!r.domain||r.domain.endsWith('.invalid')||r.contacts?.length)return null;
 return <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:12}}><label className="filter-control" style={{width:'auto'}}>Maximum candidates<select value={contactLimit} onChange={e=>setContactLimit(Number(e.target.value))}>{Array.from({length:10},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>    <button key={r.evaluation_id} className="button button-secondary" style={{width:'auto',maxWidth:'100%',whiteSpace:'normal'}} disabled={busy||providers.data?.localProviders?.domainSearch!=='ready'} onClick={async()=>{
     if(inFlight.current||!window.confirm('Request up to '+contactLimit+' candidates at '+r.domain+'? This uses one Hunter search and may consume a credit.'))return;
     inFlight.current=true;setBusy(true);setError('');setLookupResult(null);
     try{
      const result=await write('/prospects/'+r.id+'/decision-makers','POST',{evaluationId:r.evaluation_id,domain:r.domain,limit:contactLimit,confirm:true});
      if(result.status==='SERVICE_LIMIT_REACHED')setError('Hunter search capacity is unavailable. Ask the administrator to check the active credit period and remaining credits. No contact lookup was dispatched.');
      else if(result.status==='uncertain')setError('Lookup uncertain. Reconcile before retrying.');
      else if(result.status==='locked')setError('This domain has already been looked up. No repeat request was sent.');
      else if(result.status==='confirmed')setLookupResult({...result,company:r.company,domain:r.domain,evaluationId:r.evaluation_id});
      else setError('Lookup status: '+result.status+(result.issue?' · '+result.issue:''));
      await list.retry();
     }catch(e){setError(e.message);}finally{inFlight.current=false;setBusy(false);}
    }}>{busy?'Lookup in progress…':'Find decision maker · '+r.company}</button></div>;
 }
 const heading=<PageHeader eyebrow={history?'SAVED RESULTS':view==='leads'?'SCORED & RANKED':view==='decision-makers'?'CONTACT LIST':'INTELLIGENCE'} title={titles[view]} description={descriptions[view]}/>;
 return <div className="prospects-page discovery-page">
  {heading}
  {history&&<Link className="button button-secondary" href={'/prospects'+(icpId?'?'+new URLSearchParams({icpId}):'')}>Back to prospects</Link>}
  {!liveApiEnabled&&<p role="status">{list.enabled?'Saved results are available. Provider operations remain locked.':'Saved results and provider operations are unavailable.'}</p>}
  {profiles.error&&<RequestNotice request={profiles} label="ICP profiles"/>}
  {localLive&&prospects&&<div className="info-strip"><Target size={18}/><p>
   {providers.error?'Could not check provider readiness. Refresh the page.':providers.loading?'Checking Hunter…':hunter==='ready'?
     'Only newly saved companies count against your allowance. A 10-company search can temporarily reserve up to 25 units. Contacts require confirmation.':
     'Live Hunter search is locked. Check the launcher permissions and provider settings.'}
   </p></div>}
  {prospects&&localLive&&mappingPause(job,profile)&&<div className="discovery-notice">
    Search Prospects will cancel the earlier paused job before starting your new search.
  </div>}
  {prospects&&context.error&&<RequestNotice request={context} label="Offering"/>}
  {prospects&&offeringWarning&&<div className="discovery-notice is-error">{offeringWarning} Saved evaluations keep their original inputs. <Link href="/settings">Review in Settings</Link></div>}
  {prospects&&guidance?.error&&<div className="discovery-notice is-error" role="alert">{guidance.error}</div>}
  {prospects&&guidance?.headcount?.length>1&&!guidance.descriptionRequired&&<div className="discovery-notice">
    Discovery supports these ranges. This fit version cannot score combined employee ranges.
  </div>}
  {prospects&&guidance?.descriptionRequired&&<div className="discovery-notice">
    Hunter searches the approved industries, country and employee bands ({guidance.headcount.join(', ')}).
    The mandatory company description requires verified evidence. This fit version cannot score free-text company restrictions{guidance.headcount?.length>1?' or combined employee ranges':''}. Companies remain unscored.
  </div>}
  {prospects&&usage.error&&<RequestNotice request={usage} label="allowance"/>}
  {prospects&&profiles.data&&!approved.length&&<div className="info-strip"><Target size={18}/><p><strong>Approval required.</strong> Approve a current ICP before searching. <Link href="/icp-builder">Review ICPs</Link></p></div>}
  {view==='decision-makers'&&<div className="discovery-notice">
    {companyId&&<Link href={'/decision-makers?'+new URLSearchParams({icpId})}>All eligible companies</Link>}
    <p>{selectedIsApproved&&profile?.roles?.length?'Approved roles for current results · '+profile.roles.join(', '):'Select an approved ICP to review its target roles.'}</p>
    <p>Only saved contacts matching the current approved roles are shown. {localLive?'Lookup requires a separate confirmation and consumes provider capacity.':'Contact lookup runs during eligible discovery jobs.'}</p>
  </div>}
  {!history&&!companyId&&<PageFilters profilesPending={profilesPending} choices={choices} icpId={icpId} setParams={setParams} q={q} setQ={setQ} setPage={setPage}>
   {prospects&&<><label className="filter-control"><SlidersHorizontal size={16}/><select aria-label="Search quantity" value={batchSize} onChange={event=>setBatch(Number(event.target.value))}>{[10,25,50,100].map(count=><option key={count} value={count}>{count} prospects</option>)}</select></label><Button disabled={disabled} onClick={startSearch}>{busy?<><LoaderCircle size={16} className="discovery-spinner"/> Starting…</>:'Search Prospects'}</Button></>}
  </PageFilters>}
  {prospects&&profiles.data&&icpId&&!selectedIsApproved&&<div className="discovery-notice"><span>Saved results for this ICP remain available. Approve its current revision to start a new search.</span></div>}
  {prospects&&<div className="discovery-allowance"><span>Prospects remaining this period</span><strong aria-busy={allowancePending}>{allowancePending?<span className="discovery-value-skeleton" role="status" aria-label="Loading remaining allowance"/>:remaining??(usage.data?'No active allowance':'—')}</strong></div>}
  {error&&<div className="discovery-notice is-error" role="alert"><span>{error}</span></div>}
  {prospects&&job&&<JobProgress key={job.jobId} initial={job} onChange={refresh} limit={localLive?(job.searchLimit??searchLimit):undefined}/>}
    {history&&list.error?.status===404?<div className="panel">No visible qualification history. <Button variant="secondary" onClick={list.retry}>Refresh</Button></div>:companyId&&list.error?.status===404?<div className="panel">No current, eligible decision makers found for this lead. <Link href="/leads">Review leads</Link></div>:(list.loading&&!list.data&&!list.error?<WorkspaceSkeleton view={history?'prospects':view} part="results"/>:list.error?<RequestNotice request={list} label="results"/>:null)}
  {list.data&&<>
   {view==='leads'&&<div className="stats-grid three-stats discovery-stats"><StatCard label="Qualified results" value={list.data.total} note="All pages for this ICP" icon={Check}/><StatCard label="Shown on page" value={rows.length} note="Current result page" icon={Users} tone="violet"/><StatCard label="Contacts shown" value={rows.reduce((sum,row)=>sum+(row.contacts??[]).length,0)} note="Associated with qualified results" icon={Mail} tone="green"/></div>}
   {view==='leads'&&rows.map(r=><div key={r.id}>{renderLookup(r)}</div>)}
   {localLive&&(view==='decision-makers'||view==='leads')&&providers.data?.localProviders?.domainSearch!=='ready'&&<p>Lookup locked. Check Hunter access and approved pricing.</p>}
   {view==='leads'&&lookupResult&&<LookupSummary result={lookupResult}/>}
   {view==='decision-makers'&&<div className="stats-grid three-stats discovery-stats"><StatCard label="Qualified companies" value={list.data.total} icon={Building2}/><StatCard label="Eligible contacts on page" value={rows.reduce((n,r)=>n+(r.contacts??[]).length,0)} icon={Users}/><StatCard label="Email verification" value="Separate" note="Discovery does not verify deliverability" icon={Mail}/></div>}
   {view==='decision-makers'&&<div className="contact-toolbar discovery-result-toolbar"><span className="result-count">{rows.reduce((sum,row)=>sum+(row.contacts??[]).length,0)} contacts on this page · {list.data.total} qualified companies</span></div>}
   {view==='leads'?<LeadList rows={rows} icpId={icpId}/>:
    view==='decision-makers'?<DecisionMakerGrid rows={rows} icpId={icpId} onPrimary={makePrimary} busy={busy} renderLookup={renderLookup} lookupResult={lookupResult} profiles={profiles.data?.items}/>:
    rows.length&&prospects?<ProspectCards rows={rows} total={list.data.total} profiles={profiles.data?.items} onRefresh={()=>{list.retry();usage.retry();}}/>:rows.length?<ProspectTable rows={rows} icpId={icpId} history={history} onPrimary={makePrimary} busy={busy}/>:
    <div className="panel"><EmptyState title={history?'No saved qualification history':'No saved prospects yet'} detail={q?'No saved companies match your search. Clear the search or select another ICP.':history?'A saved result for this company and ICP will appear here.':'Choose an approved ICP and click Search Prospects to find companies. Browsing this page never starts a search.'} action={prospects&&!selectedIsApproved?<Link className="inline-link" href="/icp-builder">Review ICP approval <ArrowRight size={15}/></Link>:null}/></div>}
   {Number.isSafeInteger(list.data.limit)&&list.data.limit>0&&Number.isSafeInteger(list.data.total)&&list.data.total>=0&&<ResultPagination page={page} limit={list.data.limit} total={list.data.total} unit={view==='decision-makers'?'companies':'results'} onPage={next=>setPage(next)}/>}
  </>}
 </div>;
}
