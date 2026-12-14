import {useEffect,useRef,useState} from 'react';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {ArrowRight,Building2,Check,LoaderCircle,Mail,Search,SlidersHorizontal,Target,Users} from 'lucide-react';
import {Button,EmptyState,PageHeader,Pill,StatCard} from '../components/UI';
import {useFounderRead,write} from '../context/FounderContext';
import {usePrototype} from '../context/PrototypeContext';
import {canFindDecisionMakers,companyFitFields,discoveryProfiles,submitSearch,searchQuantity,mappingPause,retireMappingPause} from '../lib/discoveryProfiles.mjs';
import {api} from '../api';
import {fitOffering} from '../lib/profileFields';
import './Discovery.css';

const localLive=import.meta.env.VITE_LOCAL_LIVE==='1';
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

function JobProgress({initial,onChange,limit}){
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
 const {maximum,capped}=searchQuantity(job,limit);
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

// KI-001. Only saved facts enter the server-owned snapshot.
function FounderEvidence({row}){
 const [dirty,setDirty]=useState(false);
 const recovering=row.status==='fit_processing'&&row.previous_evaluation_id;
 const eligible=row.approvedRevision&&(row.status==='insufficient_data'||recovering);
 async function evaluate(){
   if(busy||dirty||!eligible||!record?.evidence)return;
   setBusy(true);setError('');
   try{
     await write('/prospects/'+row.id+'/re-evaluate','POST',{icpId:row.icp_id,
       previousId:recovering||row.evaluation_id,revision:row.approvedRevision,suppliedAt:record.evidence.suppliedAt});
     row.refreshFit();
   }catch(e){setError(e.message);}finally{setBusy(false);}
 }
 const [record,setRecord]=useState(null),[form,setForm]=useState({}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const path='/prospects/'+row.id+'/company-evidence';
 async function load(){setBusy(true);setError('');try{const next=await api(path);setRecord(next);setDirty(false);setForm({...next.evidence?.fields,sourceUrl:next.evidence?.sourceUrl??''});}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function save(){setBusy(true);setError('');try{setRecord(await write(path,'PUT',{version:record.version,input:form}));setDirty(false);}catch(e){setError(e.message);}finally{setBusy(false);}}
 return <div className="discovery-evidence-content"><Button variant="secondary" disabled={busy} onClick={load}>{record?'Reload company evidence':'Add company evidence'}</Button>
 {record&&<><p>Enter facts supported by the cited source. Leave unknown fields blank. Saved evidence is Founder-supplied, not independently verified, and does not change the saved score.</p>
 {Object.entries({industry:'Industry',location:'Country',company_size:'Employee band',company_type:'Legal company type',description:'Company description',sourceUrl:'HTTPS evidence URL'}).map(([key,label])=><label key={key} style={{display:'block'}}>{label}<input className="input" value={form[key]??''} maxLength={key==='sourceUrl'?2048:key==='description'?1200:200} disabled={busy||!!recovering} onChange={e=>{setDirty(true);setForm(old=>({...old,[key]:e.target.value}));}}/></label>)}
 <Button disabled={busy||!!recovering||!dirty||!form.sourceUrl} onClick={save}>Save company evidence</Button>{record.evidence&&<p>Saved evidence · {date(record.evidence.suppliedAt)}</p>}
 {record.evidence&&eligible&&<Button disabled={busy||dirty} onClick={evaluate}>{busy?'Working…':recovering?'Resume ICP Fit':'Re-evaluate ICP Fit'}</Button>}
 {record.evidence&&eligible&&<p>Uses the current approved ICP and saved evidence. AI usage and qualification allowances apply.</p>}
 {record.evidence&&!eligible&&<p>Recovery requires an approved profile and a prior insufficient-data result.</p>}</>}
 {error&&<p role="alert">{error}</p>}</div>;
}
function CompanyEvidence({row,editable=false}){
 const fields=companyFitFields(row);
 const missing=fields.filter(field=>!field.value);
 const held=row.status==='insufficient_data'&&row.mode==='icp_fit_only';
 return <details className="discovery-evidence">
  <summary>Evidence and score</summary><div className="discovery-evidence-content">
   <p>{row.source||'Source unavailable'} · Observed {date(row.observed_at??row.created_at)}</p>
   {fields.filter(field=>field.value).map(({label,value})=><p key={label}><strong>{label}</strong> · {value}</p>)}
   {!!missing.length&&<p>Missing from this observation: {missing.map(field=>field.label).join(', ')}.</p>}
   {held&&!!missing.length&&<p className="discovery-muted">Search filters alone cannot verify company details for ICP fit.</p>}
   {row.reason&&<p>{row.reason}</p>}
   {row.qualification_blocked_reason&&<p className="discovery-muted">{row.qualification_blocked_reason.replaceAll('_',' ').toLowerCase()}</p>}
   {!!row.evidence?.length&&<p>Evidence fields: {row.evidence.join(', ')}</p>}
   {!!Object.keys(row.components??{}).length&&<dl>{Object.entries(row.components).map(([name,value])=><div key={name}><dt>{name.replaceAll('_',' ')}</dt><dd>{value??'Unknown'}</dd></div>)}</dl>}
   {!!row.signals?.length&&row.signals.map((signal,index)=><p key={index}>{signal.type}: {signal.description} · confidence {signal.confidence??'unverified'}</p>)}
   <p className="discovery-muted">New trigger, signal and intent analysis is not included in ICP fit.</p>
     {row.founder_source_url&&<p>Founder citation · {row.founder_source_url}</p>}
   {editable&&localLive&&<FounderEvidence row={row}/>}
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
   <td><CompanyLink row={row} icpId={icpId||row.icp_id}/></td>
   <td><div className="discovery-status"><strong>{row.icp_name||'Saved ICP'}</strong><Pill tone={priorityTone(row.priority)}>{row.status==='insufficient_data'?'Insufficient data':row.status??'Unscored'}</Pill></div><small>{row.mode==='icp_fit_only'?'Provisional ICP fit · ':''}{row.current_revision?'Current revision':'Historical revision'}{row.icp_revision?` · ${date(row.icp_revision)}`:''}</small></td>
   <td><div className="discovery-score"><strong>{row.exact_fit_score??'—'}</strong><Pill tone={priorityTone(row.priority)}>{row.priority??'Unscored'}</Pill></div>{row.final_score!=null&&<small>Final score {row.final_score}</small>}</td>
   <td><CompanyEvidence row={row} editable={!history}/></td>
   <td>{(row.contacts??[]).length?<div className="discovery-contacts">{row.contacts.map(contact=><div className="discovery-contact" key={contact.id}><div><strong>{contact.name||'Name unavailable'}</strong><small>{contact.position||'Role unavailable'}</small></div>{contact.primary?<Pill tone="high">Primary</Pill>:<Button variant="secondary" disabled={busy||!row.evaluation_id} onClick={()=>onPrimary(contact,row.evaluation_id)}>Make primary</Button>}{contact.email&&<a className="discovery-contact-email" href={`mailto:${contact.email}`}><Mail size={13}/>{contact.email}</a>}</div>)}</div>:<span className="discovery-muted">No eligible contacts yet</span>}</td>
  </tr>)}</tbody>
 </table></div></div>;
}

function FindDecisionMakers({row,providers}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 if(!localLive||!row.current_revision||!row.evaluation_id||row.status!=='qualified')return null;
 const available=canFindDecisionMakers(row,providers);
 async function find(){
   if(!available||busy||message)return;
   setBusy(true);
   try{
     const result=await write('/prospects/'+row.id+'/decision-makers','POST',{evaluationId:row.evaluation_id});
     const messages={uncertain:'Receipt unconfirmed. Do not repeat. Request reconciliation.',
       ineligible:'Check the current approved ICP, qualification and observation expiry.',
       locked:'This lookup was already requested.',stale:'Eligibility changed. Contacts were not applied.',
       failed:'Hunter rejected this request. Check the provider receipt.',
       SUBSCRIPTION_REQUIRED:'An active subscription is required.',ALLOWANCE_EXHAUSTED:'Decision-maker allowance exhausted.',
       SERVICE_LIMIT_REACHED:'Workspace service limit reached.'};
     setMessage(result.status==='confirmed'?(result.count?result.count+' eligible contacts saved.':result.issue?'Contact ranking needs review.':'No matching contacts returned.'):
       messages[result.status]||'Check the saved lookup before continuing.');
     row.refreshFit();
   }catch{setMessage('Lookup unconfirmed. Refresh saved contacts and request reconciliation before retrying.');}
   finally{setBusy(false);}
 }
 return <div><Button disabled={!available||busy||!!message} onClick={find}>{busy?'Finding contacts…':'Find Decision Makers'}</Button>
 <p role="status">{message||(available?'One Domain Search, up to 10 candidates and 1 credit. Up to 3 matches saved.':providers?.domainSearch==='pricing_locked'?'Lookup locked pending approved pricing.':'Contact lookup locked for this lead.')}</p></div>;
}
function LeadList({rows,icpId,providers}){
 return <div className="panel discovery-lead-panel"><div className="panel-heading"><div><h2>Qualified lead queue</h2><p>Qualification status and fit are shown separately from buying intent.</p></div><span className="result-count">{rows.length} on this page</span></div>
  <div className="lead-list">{rows.map(row=>{
   const score=row.exact_fit_score, contacts=row.contacts??[];
   return <article className="lead-row discovery-lead-row" key={row.evaluation_id??row.id}>
    <div className={`lead-score ${scoreClass(score)}`}><strong>{score??'—'}</strong><span>FIT</span></div>
    <div className="lead-main"><div className="lead-title"><strong>{row.company||'Unnamed company'}</strong><Pill tone={priorityTone(row.priority)}>{row.priority??'Unscored'} fit</Pill><Pill tone="high">{row.mode==='icp_fit_only'?'Provisionally qualified':'Qualified'}</Pill></div>
     <p>{row.reason||'Qualification is based on the captured evidence and approved ICP revision.'}</p>
     <div className="lead-meta"><span>{row.icp_name||'Approved ICP'} · {row.current_revision?'Current':'Historical'} revision</span><span>{row.industry||'Industry unknown'}</span><span>{row.location||'Location unknown'}</span><span>{contacts.length} eligible decision maker{contacts.length===1?'':'s'}</span></div>
    </div><div className="lead-right">
     <FindDecisionMakers row={row} providers={providers}/>
     <Link className="button button-secondary" to={'/decision-makers?'+new URLSearchParams({icpId:row.icp_id,prospectId:row.id})}>View decision makers</Link>
     <CompanyEvidence row={row}/><CompanyLink row={row} icpId={icpId||row.icp_id}/></div>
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
  <div className="contact-card-actions">
   {contact.email&&row.current_revision&&<Link className="button button-primary" to={'/outreach?'+new URLSearchParams({icpId:row.icp_id,prospectId:row.id,evaluationId:row.evaluation_id,contactId:contact.id})}>Prepare outreach</Link>}{!contact.primary&&row.evaluation_id&&<Button variant="secondary" disabled={busy} onClick={()=>onPrimary(contact,row.evaluation_id)}>Make primary</Button>}<Link className="button button-secondary button-full" to={`/prospects/${row.id}${icpId||row.icp_id?'?'+new URLSearchParams({icpId:icpId||row.icp_id}):''}`}>View qualification <ArrowRight size={15}/></Link></div>
  <p className="source-note">Contact is shown for the role and company evidence on this qualification.</p>
 </article>)}</div>;
}

export default function Discovery({view}){
 const {id}=useParams(),prospects=view==='prospects',history=view==='history';
 const profiles=useFounderRead('/icp/profiles');
 const providers=useFounderRead(localLive&&(prospects||view==='leads')?'/ready':null);
 const {hunter,searchLimit}=providers.data?.localProviders??{};
 const usage=useFounderRead(prospects?'/subscriptions/usage':null);
 const remaining=usage.data?.categories?.find(category=>category.category==='prospects')?.remaining;
 const [params,setParams]=useSearchParams(),icpId=params.get('icpId')||'';
 const [batchSize,setBatch]=useState(25),[page,setPage]=useState(1),[q,setQ]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[jobs,setJobs]=useState({});
 const {account,fitOfferingError}=usePrototype();
 // A running API may predate the navigation warning. Read only the current
 // offering in that case, never substitute the latest ICP for the selected one.
 const context=useFounderRead(prospects&&localLive&&fitOfferingError===undefined?'/icp?view=founder':null);
 const offering=context.data?.startup&&fitOffering(context.data.startup);
 const offeringWarning=fitOfferingError??(offering?.error&&offering.count+'/600 · '+offering.error);
 const inFlight=useRef(false);
 const query=new URLSearchParams({q,page,limit:25,...(icpId?{icpId}:{})});
 const companyId=view==='decision-makers'&&params.get('prospectId');
 const path=companyId?'/prospects/'+encodeURIComponent(companyId)+'/decision-makers?'+query:history?`/prospects/${id}/intelligence?${query}`:`/${view}?${query}`;
 const list=useFounderRead(path),choices=discoveryProfiles(profiles.data?.items),approved=choices.filter(choice=>choice.searchable);
 const cached=jobs[icpId],job=running(cached)?cached:list.data?.latestJob??cached;
 const selectedIsApproved=approved.some(choice=>choice.id===icpId);
 const profile=profiles.data?.items?.find(item=>item.id===icpId);
 const guidance=profiles.data?.discovery?.[icpId];
 const disabled=!!offeringWarning||!!guidance?.error||(localLive&&hunter!=='ready')||busy||!selectedIsApproved||!remaining||running(job)||list.loading||!!list.error;
 const rows=(list.data?.items??[]).map(row=>({...row,refreshFit:()=>{list.retry();usage.retry();},
   approvedRevision:profiles.data?.items?.find(i=>i.id===row.icp_id&&i.is_approved&&i.approved_at===i.updated_at)?.approved_at,
   icp_name:profiles.data?.items?.find(profile=>profile.id===row.icp_id)?.name??'Saved ICP'}));
 function refresh(next){setJobs(previous=>({...previous,[next.icpId]:next}));list.retry();usage.retry();}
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
 async function makePrimary(contact,evaluation){setBusy(true);setError('');try{await write('/decision-makers/'+contact.id,'PATCH',{primary:true,evaluationId:evaluation});list.retry();}catch(e){setError(e.message);}finally{setBusy(false);}}
 const heading=<PageHeader eyebrow={history?'SAVED RESULTS':view==='leads'?'SCORED & RANKED':view==='decision-makers'?'CONTACT LIST':'INTELLIGENCE'} title={titles[view]} description={descriptions[view]}/>;
 return <div className="prospects-page discovery-page">
  {heading}
  <RequestNotice request={profiles} label="ICP profiles"/>
  {localLive&&prospects&&<div className="info-strip"><Target size={18}/><p>
   {providers.error?'Could not check provider readiness. Refresh the page.':providers.loading?'Checking Hunter…':hunter==='ready'?
     'One live search for up to 10 companies. Up to 25 units can be held temporarily. Only new companies count against your allowance. Paid contact lookups are off.':
     hunter==='used'||hunter==='reserved'?'The single local search has been requested. Paid contact lookups are off.':
     'Live Hunter search is locked. Check the launcher permissions and provider settings.'}
   </p></div>}
  {prospects&&localLive&&mappingPause(job,profile)&&<div className="discovery-notice">
    Search Prospects will cancel the earlier paused job before starting your new search.
  </div>}
  {prospects&&context.error&&<RequestNotice request={context} label="Offering"/>}
  {prospects&&offeringWarning&&<div className="discovery-notice is-error">{offeringWarning} Saved evaluations keep their original inputs. <Link to="/settings">Review in Settings</Link></div>}
  {prospects&&guidance?.error&&<div className="discovery-notice is-error" role="alert">{guidance.error}</div>}
  {prospects&&guidance?.headcount?.length>1&&!guidance.descriptionRequired&&<div className="discovery-notice">
    Discovery supports these ranges. This fit version cannot score combined employee ranges.
  </div>}
  {prospects&&guidance?.descriptionRequired&&<div className="discovery-notice">
    Hunter searches the approved industries, country and employee bands ({guidance.headcount.join(', ')}).
    The mandatory company description requires verified evidence. This fit version cannot score free-text company restrictions{guidance.headcount?.length>1?' or combined employee ranges':''}. Companies remain unscored.
  </div>}
  {prospects&&<RequestNotice request={usage} label="allowance"/>}
  {prospects&&profiles.data&&!approved.length&&<div className="info-strip"><Target size={18}/><p><strong>Approval required.</strong> Approve a current ICP before searching. <Link to="/icp-builder">Review ICPs</Link></p></div>}
  {view==='decision-makers'&&<div className="discovery-notice">
    {companyId&&<Link to={'/decision-makers?'+new URLSearchParams({icpId})}>All eligible companies</Link>}
    <p>{selectedIsApproved&&profile?.roles?.length?'Approved roles for current results · '+profile.roles.join(', '):'Select an approved ICP to review its target roles.'}</p>
    <p>Only saved contacts matching the current approved roles are shown. {localLive?'Authorized contact lookup is available from eligible Leads only.':'Contact lookup runs during eligible discovery jobs.'}</p>
  </div>}
  {!history&&!companyId&&<PageFilters choices={choices} icpId={icpId} setParams={setParams} q={q} setQ={setQ} setPage={setPage}>
   {prospects&&<><label className="filter-control"><SlidersHorizontal size={16}/>{localLive?<span>Up to 10 prospects</span>:<select aria-label="Search quantity" value={batchSize} onChange={event=>setBatch(Number(event.target.value))}>{[25,50,100].map(count=><option key={count} value={count}>{count} prospects</option>)}</select>}</label><Button disabled={disabled} onClick={startSearch}>{busy?<><LoaderCircle size={16} className="discovery-spinner"/> Starting…</>:'Search Prospects'}</Button></>}
  </PageFilters>}
  {prospects&&profiles.data&&icpId&&!selectedIsApproved&&<div className="discovery-notice"><span>Saved results for this ICP remain available. Approve its current revision to start a new search.</span></div>}
  {prospects&&<div className="discovery-allowance"><span>Prospects remaining this period</span><strong>{remaining??(usage.data?'No active allowance':'—')}</strong></div>}
  {error&&<div className="discovery-notice is-error" role="alert"><span>{error}</span></div>}
  {prospects&&job&&<JobProgress key={job.jobId} initial={job} onChange={refresh} limit={localLive?(searchLimit??10):undefined}/>}
    <RequestNotice request={list} label="results"/>
  {list.data&&<>
   {view==='leads'&&<div className="stats-grid three-stats discovery-stats"><StatCard label="Qualified results" value={list.data.total} note="All pages for this ICP" icon={Check}/><StatCard label="Shown on page" value={rows.length} note="Current result page" icon={Users} tone="violet"/><StatCard label="Contacts shown" value={rows.reduce((sum,row)=>sum+(row.contacts??[]).length,0)} note="Associated with qualified results" icon={Mail} tone="green"/></div>}
   {view==='decision-makers'&&<div className="contact-toolbar discovery-result-toolbar"><span className="result-count">{rows.reduce((sum,row)=>sum+(row.contacts??[]).length,0)} contacts on this page · {list.data.total} qualified companies</span></div>}
   {view==='leads'?<LeadList rows={rows} icpId={icpId} providers={providers.data?.localProviders}/>:
    view==='decision-makers'?<DecisionMakerGrid rows={rows} icpId={icpId} onPrimary={makePrimary} busy={busy}/>:
    rows.length?<ProspectTable rows={rows} icpId={icpId} history={history} onPrimary={makePrimary} busy={busy}/>:
    <div className="panel"><EmptyState title={history?'No saved qualification history':'No saved prospects yet'} detail={history?'A saved result for this company and ICP will appear here.':'Choose an approved ICP and click Search Prospects to find companies. Browsing this page never starts a search.'} action={prospects&&!selectedIsApproved?<Link className="inline-link" to="/icp-builder">Review ICP approval <ArrowRight size={15}/></Link>:null}/></div>}
   <ResultPagination page={page} limit={list.data.limit} total={list.data.total} onPage={next=>setPage(next)}/>
  </>}
 </div>;
}
