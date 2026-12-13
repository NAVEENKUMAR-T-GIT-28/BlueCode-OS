import {useEffect,useRef,useState} from 'react';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {ArrowRight,Building2,Check,LoaderCircle,Mail,Search,SlidersHorizontal,Target,Users} from 'lucide-react';
import {Button,EmptyState,PageHeader,Pill,StatCard} from '../components/UI';
import {useFounderRead,write} from '../context/FounderContext';
import {usePrototype} from '../context/PrototypeContext';
import {discoveryProfiles,submitSearch} from '../lib/discoveryProfiles.mjs';
import {api} from '../api';
import './Discovery.css';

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
 if(request.loading)return <div className="discovery-notice is-loading" role="status"><LoaderCircle size={18} className="discovery-spinner"/><span>Loading {label.toLowerCase()}…</span></div>;
 return null;
}

function JobProgress({initial,onChange}){
 const [job,setJob]=useState(initial),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const onChangeRef=useRef(onChange);onChangeRef.current=onChange;
 useEffect(()=>{
  if(!running(job))return;
  let active=true;
  const timer=setTimeout(async()=>{
   try{const next=await api('/prospects/discovery-jobs/'+job.jobId);if(!active)return;setJob(next);if(!running(next)||next.discovered!==job.discovered||next.evaluated!==job.evaluated)onChangeRef.current(next);}
   catch(e){if(active)setError(e.message);}
  },3000);
  return()=>{active=false;clearTimeout(timer);};
 },[job,retry]);
 async function cancel(){try{const next=await write('/prospects/discovery-jobs/'+job.jobId+'/cancel','POST',{});setJob(next);onChangeRef.current(next);}catch(e){setError(e.message);}}
 const status=job.status.replaceAll('_',' ');
 return <section className="panel discovery-job" aria-live="polite">
  <div className="discovery-job-heading"><div><span className="eyebrow">PROSPECT SEARCH</span><h2>Search progress</h2></div><Pill tone={running(job)?'high':job.status==='completed'?'high':'neutral'}>{status}</Pill></div>
  <div className="discovery-job-meta"><span>ICP revision {date(job.revision)}</span><span>{job.requestedCount} requested</span><span>{job.effectiveCount} allowance available</span></div>
  <progress max={Math.max(1,job.effectiveCount)} value={job.discovered} aria-label="Companies found"/>
  <div className="discovery-job-counts"><span><strong>{job.discovered}</strong> found</span><span><strong>{job.evaluated}</strong> evaluated</span><span><strong>{job.qualified}</strong> qualified</span><span><strong>{job.searched}</strong> contact searches</span></div>
  {job.reason&&<p className="discovery-job-reason">{job.reason==='UNMAPPED_CRITERIA'
    ? 'Review the ICP. Use one country, a supported headcount range and an exact company type. Free-text exclusions cannot be mapped.'
    :job.reason==='PROVIDER_REJECTED'&&running(job)?'Provider rate limit reached. Waiting to retry.'
    :job.reason.replaceAll('_',' ').toLowerCase()}</p>}
  {error&&<p className="discovery-inline-error" role="alert">{error} <button type="button" onClick={()=>{setError('');setRetry(n=>n+1);}}>Retry progress</button></p>}
  {(running(job)||job.status==='paused')&&<div className="discovery-job-actions"><Button variant="secondary" onClick={cancel}>Cancel remaining work</Button></div>}
 </section>;
}

function PageFilters({choices,icpId,setParams,q,setQ,setPage,children}){
 return <section className="discovery-controls" aria-label="Filter saved results">
  <label className="filter-control"><Target size={16} aria-hidden="true"/><select aria-label="Filter by ICP" value={icpId} onChange={e=>{setParams(e.target.value?{icpId:e.target.value}:{});setPage(1);}}>
   <option value="">All saved ICPs</option>{choices.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}
  </select></label>
  <label className="search-box"><Search size={16} aria-hidden="true"/><input aria-label="Search saved companies or domains" placeholder="Search companies or domains" maxLength={200} value={q} onChange={e=>{setQ(e.target.value);setPage(1);}}/></label>
  {children}
 </section>;
}

function ResultPagination({page,limit,total,onPage}){
 return <nav className="table-footer discovery-pagination" aria-label="Result pages">
  <span>{total?`Showing ${(page-1)*limit+1}–${Math.min(page*limit,total)} of ${total}`:'No results'}</span>
  <div><Button variant="secondary" disabled={page<=1} onClick={()=>onPage(page-1)}>Previous</Button><span>Page {page} of {Math.max(1,Math.ceil(total/limit))}</span><Button variant="secondary" disabled={page*limit>=total} onClick={()=>onPage(page+1)}>Next</Button></div>
 </nav>;
}

function CompanyEvidence({row}){
 return <details className="discovery-evidence">
  <summary>Evidence and score</summary><div className="discovery-evidence-content">
   <p>{row.source||'Source unavailable'} · Observed {date(row.observed_at??row.created_at)}</p>
   <p>{[row.industry,row.location,row.company_size,row.company_type].map(v=>v||'Unknown').join(' · ')}</p>
   {row.description&&<p>{row.description}</p>}{row.reason&&<p>{row.reason}</p>}
   {row.qualification_blocked_reason&&<p className="discovery-muted">{row.qualification_blocked_reason.replaceAll('_',' ').toLowerCase()}</p>}
   {!!row.evidence?.length&&<p>Evidence fields: {row.evidence.join(', ')}</p>}
   {!!Object.keys(row.components??{}).length&&<dl>{Object.entries(row.components).map(([name,value])=><div key={name}><dt>{name.replaceAll('_',' ')}</dt><dd>{value??'Unknown'}</dd></div>)}</dl>}
   {!!row.signals?.length&&row.signals.map((signal,index)=><p key={index}>{signal.type}: {signal.description} · confidence {signal.confidence??'unverified'}</p>)}
   <p className="discovery-muted">New trigger, signal and intent analysis is not included in ICP fit.</p>
  </div>
 </details>;
}

function CompanyLink({row,icpId}){
 const query=new URLSearchParams();if(icpId)query.set('icpId',icpId);
 return <Link className="discovery-company-link" aria-label={`View ${row.company||'company'} qualification`} title={`View ${row.company||'company'} qualification`} to={`/prospects/${row.id}${query.toString()?'?'+query:''}`}><span className="company-avatar"><Building2 size={17}/></span><span><strong>{row.company||'Unnamed company'}</strong><small>{row.domain||'Domain unavailable'}</small></span><ArrowRight size={16}/></Link>;
}

function ProspectTable({rows,icpId,history,onPrimary,busy}){
 return <div className="table-panel discovery-table-panel"><div className="table-scroll discovery-table-scroll"><table className="data-table discovery-table">
  <thead><tr><th scope="col">Company</th><th scope="col">ICP and status</th><th scope="col">Fit</th><th scope="col">Evidence</th><th scope="col">Decision makers</th></tr></thead>
  <tbody>{rows.map(row=><tr key={row.evaluation_id??row.id}>
   <td><CompanyLink row={row} icpId={icpId}/></td>
   <td><div className="discovery-status"><strong>{row.icp_name||'Saved ICP'}</strong><Pill tone={priorityTone(row.priority)}>{row.status??'Unscored'}</Pill></div><small>{row.mode==='icp_fit_only'?'Provisional ICP fit · ':''}{row.current_revision?'Current revision':'Historical revision'}{row.icp_revision?` · ${date(row.icp_revision)}`:''}</small></td>
   <td><div className="discovery-score"><strong>{row.exact_fit_score??'—'}</strong><Pill tone={priorityTone(row.priority)}>{row.priority??'Unscored'}</Pill></div>{row.final_score!=null&&<small>Final score {row.final_score}</small>}</td>
   <td><CompanyEvidence row={row}/></td>
   <td>{(row.contacts??[]).length?<div className="discovery-contacts">{row.contacts.map(contact=><div className="discovery-contact" key={contact.id}><div><strong>{contact.name||'Name unavailable'}</strong><small>{contact.position||'Role unavailable'}</small></div>{contact.primary?<Pill tone="high">Primary</Pill>:<Button variant="secondary" disabled={busy||!row.evaluation_id} onClick={()=>onPrimary(contact,row.evaluation_id)}>Make primary</Button>}{contact.email&&<a className="discovery-contact-email" href={`mailto:${contact.email}`}><Mail size={13}/>{contact.email}</a>}</div>)}</div>:<span className="discovery-muted">No eligible contacts yet</span>}</td>
  </tr>)}</tbody>
 </table></div></div>;
}

function LeadList({rows,icpId}){
 return <div className="panel discovery-lead-panel"><div className="panel-heading"><div><h2>Qualified lead queue</h2><p>Qualification status and fit are shown separately from buying intent.</p></div><span className="result-count">{rows.length} on this page</span></div>
  <div className="lead-list">{rows.map(row=>{
   const score=row.exact_fit_score, contacts=row.contacts??[];
   return <article className="lead-row discovery-lead-row" key={row.evaluation_id??row.id}>
    <div className={`lead-score ${scoreClass(score)}`}><strong>{score??'—'}</strong><span>FIT</span></div>
    <div className="lead-main"><div className="lead-title"><strong>{row.company||'Unnamed company'}</strong><Pill tone={priorityTone(row.priority)}>{row.priority??'Unscored'} fit</Pill><Pill tone="high">Qualified</Pill></div>
     <p>{row.reason||'Qualification is based on the captured evidence and approved ICP revision.'}</p>
     <div className="lead-meta"><span>{row.icp_name||'Approved ICP'} · {row.current_revision?'Current':'Historical'} revision</span><span>{row.industry||'Industry unknown'}</span><span>{row.location||'Location unknown'}</span><span>{contacts.length} eligible decision maker{contacts.length===1?'':'s'}</span></div>
    </div><div className="lead-right"><CompanyEvidence row={row}/><CompanyLink row={row} icpId={icpId}/></div>
   </article>;
  })}</div>
  {!rows.length&&<EmptyState title="No qualified leads yet" detail="Qualified companies will appear here after you run a search from Prospects."/>}
 </div>;
}

function DecisionMakerGrid({rows,icpId,onPrimary,busy}){
 const contacts=rows.flatMap(row=>(row.contacts??[]).map(contact=>({row,contact})));
 if(!contacts.length)return <div className="panel"><EmptyState title="No eligible decision makers yet" detail="Contacts appear after a company qualifies and a matching contact is found for the approved ICP roles."/></div>;
 return <div className="contact-grid discovery-contact-grid">{contacts.map(({row,contact})=><article className="contact-detail-card" key={`${row.evaluation_id}:${contact.id}`}>
  <div className="contact-card-top"><div className="contact-avatar large">{(contact.name||'?').split(/\s+/).map(part=>part[0]).join('').slice(0,2).toUpperCase()}</div><Pill tone={row.priority?priorityTone(row.priority):'neutral'}>{row.exact_fit_score??'—'} fit</Pill></div>
  <h3>{contact.name||'Name unavailable'}</h3><p className="contact-role">{contact.position||'Role unavailable'}{contact.primary?' · Primary contact':''}</p>
  <div className="contact-company"><div className="company-avatar">{(row.company||'?').slice(0,1).toUpperCase()}</div><div><strong>{row.company||'Unnamed company'}</strong><span>{row.industry||'Industry unknown'} · {row.location||'Location unknown'}</span></div></div>
  {contact.email&&<div className="contact-email"><Mail size={15}/><a href={`mailto:${contact.email}`}>{contact.email}</a></div>}
  <div className="discovery-contact-meta"><span>{row.icp_name||'Approved ICP'}</span><span>{row.current_revision?'Current':'Historical'} revision</span></div>
  <div className="contact-card-actions">{!contact.primary&&row.evaluation_id&&<Button variant="secondary" disabled={busy} onClick={()=>onPrimary(contact,row.evaluation_id)}>Make primary</Button>}<Link className="button button-secondary button-full" to={`/prospects/${row.id}${icpId||row.icp_id?'?'+new URLSearchParams({icpId:icpId||row.icp_id}):''}`}>View qualification <ArrowRight size={15}/></Link></div>
  <p className="source-note">Contact is shown for the role and company evidence on this qualification.</p>
 </article>)}</div>;
}

export default function Discovery({view}){
 const {id}=useParams(),prospects=view==='prospects',history=view==='history';
 const profiles=useFounderRead('/icp/profiles');
 const usage=useFounderRead(prospects?'/subscriptions/usage':null);
 const remaining=usage.data?.categories?.find(category=>category.category==='prospects')?.remaining;
 const [params,setParams]=useSearchParams(),icpId=params.get('icpId')||'';
 const [batchSize,setBatch]=useState(25),[page,setPage]=useState(1),[q,setQ]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[jobs,setJobs]=useState({});
 const {account}=usePrototype();
 const inFlight=useRef(false);
 const query=new URLSearchParams({q,page,limit:25,...(icpId?{icpId}:{})});
 const path=history?`/prospects/${id}/intelligence?${query}`:`/${view}?${query}`;
 const list=useFounderRead(path),choices=discoveryProfiles(profiles.data?.items),approved=choices.filter(choice=>choice.searchable);
 const cached=jobs[icpId],job=running(cached)?cached:list.data?.latestJob??cached;
 const selectedIsApproved=approved.some(choice=>choice.id===icpId);
 const disabled=busy||!selectedIsApproved||!remaining||running(job)||list.loading||!!list.error;
 const rows=(list.data?.items??[]).map(row=>({...row,icp_name:profiles.data?.items?.find(profile=>profile.id===row.icp_id)?.name??'Saved ICP'}));
 function refresh(next){setJobs(previous=>({...previous,[next.icpId]:next}));list.retry();usage.retry();}
 async function startSearch(){
  if(inFlight.current||disabled)return;
  inFlight.current=true;setBusy(true);setError('');
  try{
   const profile=profiles.data.items.find(item=>item.id===icpId);
   const next=await submitSearch(account,profile,batchSize,payload=>write('/prospects/discover','POST',payload));
   setPage(1);refresh(next);
  }
  catch(e){setError(e.message);list.retry();}
  finally{inFlight.current=false;setBusy(false);}
 }
 async function makePrimary(contact,evaluation){setBusy(true);setError('');try{await write('/decision-makers/'+contact.id,'PATCH',{primary:true,evaluationId:evaluation});list.retry();}catch(e){setError(e.message);}finally{setBusy(false);}}
 const heading=<PageHeader eyebrow={history?'SAVED RESULTS':view==='leads'?'SCORED & RANKED':view==='decision-makers'?'CONTACT LIST':'INTELLIGENCE'} title={titles[view]} description={descriptions[view]}/>;
 return <div className="prospects-page discovery-page">
  {heading}
  <RequestNotice request={profiles} label="ICP profiles"/>
  {prospects&&<RequestNotice request={usage} label="allowance"/>}
  {prospects&&profiles.data&&!approved.length&&<div className="info-strip"><Target size={18}/><p><strong>Approval required.</strong> Approve a current ICP before searching. <Link to="/icp-builder">Review ICPs</Link></p></div>}
  {!history&&<PageFilters choices={choices} icpId={icpId} setParams={setParams} q={q} setQ={setQ} setPage={setPage}>
   {prospects&&<><label className="filter-control"><SlidersHorizontal size={16}/><select aria-label="Search quantity" value={batchSize} onChange={event=>setBatch(Number(event.target.value))}>{[25,50,100].map(count=><option key={count} value={count}>{count} prospects</option>)}</select></label><Button disabled={disabled} onClick={startSearch}>{busy?<><LoaderCircle size={16} className="discovery-spinner"/> Starting…</>:'Search Prospects'}</Button></>}
  </PageFilters>}
  {prospects&&profiles.data&&icpId&&!selectedIsApproved&&<div className="discovery-notice"><span>Saved results for this ICP remain available. Approve its current revision to start a new search.</span></div>}
  {prospects&&<div className="discovery-allowance"><span>Prospects remaining this period</span><strong>{remaining??(usage.data?'No active allowance':'—')}</strong></div>}
  {error&&<div className="discovery-notice is-error" role="alert"><span>{error}</span></div>}
  {prospects&&job&&<JobProgress key={job.jobId} initial={job} onChange={refresh}/>}
  <RequestNotice request={list} label="results"/>
  {list.data&&<>
   {view==='leads'&&<div className="stats-grid three-stats discovery-stats"><StatCard label="Qualified results" value={list.data.total} note="All pages for this ICP" icon={Check}/><StatCard label="Shown on page" value={rows.length} note="Current result page" icon={Users} tone="violet"/><StatCard label="Contacts shown" value={rows.reduce((sum,row)=>sum+(row.contacts??[]).length,0)} note="Associated with qualified results" icon={Mail} tone="green"/></div>}
   {view==='decision-makers'&&<div className="contact-toolbar discovery-result-toolbar"><span className="result-count">{rows.reduce((sum,row)=>sum+(row.contacts??[]).length,0)} contacts on this page · {list.data.total} qualified companies</span></div>}
   {view==='leads'?<LeadList rows={rows} icpId={icpId}/>:
    view==='decision-makers'?<DecisionMakerGrid rows={rows} icpId={icpId} onPrimary={makePrimary} busy={busy}/>:
    rows.length?<ProspectTable rows={rows} icpId={icpId} history={history} onPrimary={makePrimary} busy={busy}/>:
    <div className="panel"><EmptyState title={history?'No saved qualification history':'No saved prospects yet'} detail={history?'A saved result for this company and ICP will appear here.':'Choose an approved ICP and click Search Prospects to find companies. Browsing this page never starts a search.'} action={prospects&&!selectedIsApproved?<Link className="inline-link" to="/icp-builder">Review ICP approval <ArrowRight size={15}/></Link>:null}/></div>}
   <ResultPagination page={page} limit={list.data.limit} total={list.data.total} onPage={next=>setPage(next)}/>
  </>}
 </div>;
}
