import {useEffect,useRef,useState} from 'react';
import {Link,useParams,useSearchParams} from 'react-router-dom';
import {PageHeader,Button} from '../components/UI';
import {useFounderRead,RequestState,write} from '../context/FounderContext';
import {discoveryProfiles} from '../lib/discoveryProfiles.mjs';
import {api} from '../api';

const running=j=>['queued','discovering','qualifying','finding_contacts'].includes(j?.status);
const titles={prospects:'Prospects',leads:'Leads','decision-makers':'Decision Makers',history:'Qualification history'};
const date=value=>value?new Date(value).toLocaleString():'Unknown';

function Job({initial,onChange}){
  const [job,setJob]=useState(initial);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const callback=useRef(onChange);
  callback.current=onChange;
  useEffect(()=>{
    if(!running(job))return;
    let active=true;
    const timer=setTimeout(async()=>{
      try{
        const next=await api('/prospects/discovery-jobs/'+job.jobId);
        if(!active)return;
        setJob(next);
        if(!running(next)||next.discovered!==job.discovered||next.evaluated!==job.evaluated)callback.current(next);
      }catch(e){if(active)setError(e.message);}
    },3000);
    return ()=>{active=false;clearTimeout(timer);};
  },[job,retry]);
  async function cancel(){
    try{
      const next=await write('/prospects/discovery-jobs/'+job.jobId+'/cancel','POST',{});
      setJob(next);
      callback.current(next);
    }catch(e){setError(e.message);}
  }
  return <section className="panel settings-panel" aria-live="polite">
    <strong>Search · {job.status.replaceAll('_',' ')}</strong>
    <p>ICP revision {date(job.revision)} · {job.requestedCount} requested · {job.effectiveCount} allowed</p>
    <progress max={job.effectiveCount} value={job.discovered} aria-label="Companies found"/>
    <p>{job.discovered} found · {job.evaluated} evaluated · {job.qualified} qualified · {job.searched} contact searches</p>
    {job.reason&&<p>{job.reason.replaceAll('_',' ').toLowerCase()}</p>}
    {(running(job)||job.status==='paused')&&<Button variant="secondary" onClick={cancel}>Cancel remaining work</Button>}
    {error&&<p role="alert">{error} <button onClick={()=>{setError('');setRetry(n=>n+1);}}>Retry progress</button></p>}
  </section>;
}

export default function Discovery({view}){
  const {id}=useParams();
  const prospects=view==='prospects', history=view==='history';
  const profiles=useFounderRead('/icp/profiles');
  const usage=useFounderRead(prospects?'/subscriptions/usage':null);
  const remaining=usage.data?.categories?.find(c=>c.category==='prospects')?.remaining;
  const [params,setParams]=useSearchParams();
  const icpId=params.get('icpId')||'';
  const [batchSize,setBatch]=useState(25);
  const [page,setPage]=useState(1);
  const [q,search]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [jobs,setJobs]=useState({});
  const inFlight=useRef(false);
  const keys=useRef(new Map());
  const path=history?'/prospects/'+id+'/intelligence':'/'+view;
  const list=useFounderRead(path+'?'+new URLSearchParams({q,page,...(icpId?{icpId}:{})}));
  const cached=jobs[icpId];
  const job=running(cached)?cached:list.data?.latestJob??cached;
  const choices=discoveryProfiles(profiles.data?.items);
  const approved=choices.filter(i=>i.searchable);
  const disabled=busy||!approved.some(i=>i.id===icpId)||!remaining||running(job)||list.loading||!!list.error;
  function refresh(next){
    setJobs(prev=>({...prev,[next.icpId]:next}));
    list.retry();
    usage.retry();
  }
  async function start(){
    if(inFlight.current||disabled)return;
    inFlight.current=true;
    setBusy(true);setError('');
    const selection=icpId+':'+batchSize;
    try{
      if(!keys.current.has(selection))keys.current.set(selection,crypto.randomUUID());
      const next=await write('/prospects/discover','POST',{icpId,batchSize,idempotencyKey:keys.current.get(selection)});
      keys.current.delete(selection);
      setPage(1);refresh(next);
    }catch(e){setError(e.message);list.retry();}
    finally{inFlight.current=false;setBusy(false);}
  }
  async function primary(contact,evaluationId){
    setBusy(true);setError('');
    try{await write('/decision-makers/'+contact.id,'PATCH',{primary:true,evaluationId});list.retry();}
    catch(e){setError(e.message);}
    finally{setBusy(false);}
  }
  return <div className="prospects-page">
    <PageHeader eyebrow="INTELLIGENCE" title={titles[view]} description={prospects?'Choose an approved ICP to search. Browsing saved companies uses no allowance.':'Saved evidence only. Provisional fit does not establish buying intent.'}/>
    <RequestState request={profiles}/>
    {prospects&&profiles.data&&!approved.length&&<p>Approve a current ICP before searching. <Link to="/icp-builder">Review ICPs</Link></p>}
    {prospects&&<><RequestState request={usage}/><p>{remaining!=null?remaining+' prospects remaining':usage.data?'No active prospect allowance':''}</p></>}
    {!history&&<section className="prospects-toolbar">
      <label>ICP <select value={icpId} disabled={busy} onChange={e=>{setParams(e.target.value?{icpId:e.target.value}:{});setPage(1);setError('');}}>
        <option value="">All saved companies</option>
        {choices.map(i=><option key={i.id} value={i.id}>{i.label}</option>)}
      </select></label>
      {prospects&&<>
        <label>Quantity <select value={batchSize} disabled={busy} onChange={e=>setBatch(Number(e.target.value))}>
          {[25,50,100].map(n=><option key={n}>{n}</option>)}
        </select></label>
        <Button disabled={disabled} onClick={start}>{busy?'Submitting…':'Search Prospects'}</Button>
      </>}
      <div className="prospects-search"><input aria-label="Filter saved companies" placeholder="Company or domain" maxLength={200} value={q} onChange={e=>{search(e.target.value);setPage(1);}}/></div>
    </section>}
    {prospects&&choices.some(i=>i.id===icpId&&!i.searchable)&&<p>Showing saved results. Approve the current revision to run a new search.</p>}
    {error&&<p role="alert">{error}</p>}
    {prospects&&job&&<Job key={job.jobId} initial={job} onChange={refresh}/>}
    <RequestState request={list}/>
    {list.data&&<>
      <p className="prospects-result-count">{list.data.total} saved results</p>
      {!list.data.items.length?<p>No saved results for this selection.</p>:
      <div className="table-panel prospects-table-panel"><div className="table-scroll prospects-table-scroll">
        <table className="data-table prospects-table">
          <thead><tr><th>Company</th><th>ICP and status</th><th>Fit</th><th>Evidence</th><th>Contacts</th></tr></thead>
          <tbody>{list.data.items.map(row=><tr key={row.evaluation_id??row.id}>
            <td><Link to={'/prospects/'+row.id+(icpId?'?icpId='+icpId:'')}>{row.company}</Link><p>{row.domain}</p></td>
            <td>{profiles.data?.items.find(i=>i.id===row.icp_id)?.name}
              <p>{row.status??'Unscored'} {row.mode==='icp_fit_only'?'· Provisional':''}</p>
              {row.icp_revision&&<small>{row.current_revision?'Current':'Historical'} · {date(row.icp_revision)}</small>}
              <p>{row.qualification_blocked_reason}</p>
            </td>
            <td>{row.exact_fit_score??'—'} · {row.priority}<p>Final {row.final_score??'pending'}</p></td>
            <td><details open={history}><summary>View evidence</summary>
              <p>{row.source} · {date(row.observed_at??row.created_at)}</p>
              <p>{[row.industry,row.location,row.company_size,row.company_type].map(v=>v||'Unknown').join(' · ')}</p>
              <p>{row.description}</p><p>{row.reason}</p>
              {row.issues&&<p>{row.issues.replaceAll('_',' ').toLowerCase()}</p>}
              <p>{row.evidence?.join(', ')}</p>
              {Object.entries(row.components??{}).map(([field,value])=><div key={field}>{field} · {value??'Unknown'}</div>)}
              {row.signals?.map((signal,i)=><p key={i}>{signal.type} · {signal.description} ({signal.confidence??'unverified'})</p>)}
              <p>New trigger, signal and intent analysis pending</p>
            </details></td>
            <td>{row.contacts.length?row.contacts.map(c=><div key={c.id}>
              <strong>{c.name}</strong> · {c.position}<p>{c.email} · {c.confidence??'Unknown'} confidence</p>
              {c.primary?'Primary':<Button variant="secondary" disabled={busy} onClick={()=>primary(c,row.evaluation_id)}>Make primary</Button>}
            </div>):'—'}</td>
          </tr>)}</tbody>
        </table>
      </div></div>}
      <div className="prospects-toolbar">
        <Button variant="secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</Button>
        <span>Page {page}</span>
        <Button variant="secondary" disabled={page*list.data.limit>=list.data.total} onClick={()=>setPage(page+1)}>Next</Button>
      </div>
    </>}
  </div>;
}
