"use client";
import WorkspaceSkeleton from "../../shared/components/ui/WorkspaceSkeleton.jsx";
import { LoadingState } from "../../shared/components/ui/AsyncStates.jsx";
import {liveApiEnabled} from "../../config/passive.js";
import {generateFollowup} from "./followupRequest.mjs";
import { CalendarClock, CheckCircle2, ArrowRight, Clock, Mail } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "../../shared/api/client.js";
import { PageHeader, Pill } from "../../shared/components/ui/UI.jsx";

const date = value => value ? new Date(value).toLocaleString() : "—";
function stageStatus(row, stage) {
  if (stage === 1 && row.first_sent_at) {
    return row.status === 'replied' && !row.second_sent_at ? 'Replied' : 'Sent';
  }
  if (row.status === 'completed_no_reply') return 'No reply';
  if (row.status === 'replied') return 'Replied';
  if (['paused', 'cancelled'].includes(row.status)) return row.status === 'paused' ? 'Paused' : 'Cancelled';
  if(row.status==='due'&&row.actionable&&!row.send_revision)return 'Due';
  return stage === 2 && row.second_sent_at ? 'Sent' : 'Queued';
}

function isActiveStage(row,stage) {
  const prospect=row.outreach?.prospects||{};
  return ['new','waiting','due','paused'].includes(row.status) && Number(row.stage)===stage && !row.outreach?.replyIntent && !row.outreach?.outreach_replies?.length && !prospect.meetingBooked && !prospect.meetingBookedAt && !/meeting booked|unsubscribed|hard bounce|not interested/i.test(prospect.status||'') && !(stage===1?row.first_sent_at:row.second_sent_at);
}
async function loadStage(stage, isActive) {
  const rows = new Map();
  let offset = 0;
  while (isActive()) {
    const page = await api('/follow-ups?' + new URLSearchParams({stage, view:'all', limit:100, offset}));
    if (!Array.isArray(page.followUps)) throw new Error('Unable to load follow-ups.');
    for (const row of page.followUps) rows.set(row.id, row);
    offset += page.followUps.length;
    if (!page.followUps.length || offset >= page.total) break;
  }
  return [...rows.values()];
}

function Sequence({ blocked, row, stage, changed, actionLock, locked, setLocked }) {
  const actionable = row.status==='due' && row.actionable===true && !row.send_revision;
  const timing = actionable ? 'Ready for review' : row.status==='due' ? 'Next check' : 'Scheduled';
  const [expanded,setExpanded]=useState(false);
  const [first,setFirst]=useState(row.first_body??"");
  const [second,setSecond]=useState(row.final_body||"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const prospect=row.outreach.prospects;
  const person=(prospect.decision_makers||[]).find(c=>c.email?.toLowerCase()===row.original.recipient.toLowerCase());
  const active=isActiveStage(row,stage);
  const dirty=stage===1?first!==(row.first_body??""):second!==(row.final_body??"");
  async function update(action) {
    if(!liveApiEnabled||actionLock.current||(action==='send'&&blocked))return;
    if(action==='send'&&!window.confirm('Send this approved follow-up to '+row.original.recipient+'?'))return;
    actionLock.current=true;setLocked(true);
    setBusy(true);setError("");
    try {
      const submit=payload=>api('/follow-ups/'+row.id,{method:'PATCH',body:JSON.stringify(payload)});
      if(action==='generate')await generateFollowup(row,stage,submit);
      else await submit({action,stage,revisionId:row.revision_id,body:action==='edit'?(stage===1?first:second):undefined,
        confirm:action==='send'?true:undefined});
      changed(action==='approve'?'Follow-up approved. No email sent.':'Sequence updated.');
    } catch(e){setError(e.message);} finally {actionLock.current=false;setLocked(false);setBusy(false);}
  }
  return <article className="panel bc-follow-card" style={{padding:18}}><div className="followup-row" style={{padding:0,border:0,boxShadow:'none',flexWrap:'wrap'}}><div className="followup-status-icon"><Clock size={20}/></div><div className="followup-main"><div className="followup-title"><strong>{prospect.company}</strong><Pill tone={stageStatus(row,stage)==='Replied'?'green':['Queued','Due'].includes(stageStatus(row,stage))?'high':stageStatus(row,stage)==='Cancelled'?'low':'blue'}>{stageStatus(row,stage)}</Pill></div><p>{['Queued','Due'].includes(stageStatus(row,stage))?`Follow-up ${stage} · ${actionable ? timing : timing+' '+date(row.next_at)}`:`Follow-up ${stage} · ${stageStatus(row,stage)}`}</p><div className="followup-sub"><span><Mail size={15}/>{row.original.subject}</span><span>{person?.name || row.original.recipient}</span></div></div><Link className="button button-secondary" href={'/outreach?id='+encodeURIComponent(row.outreach_id)+'&review=1'}><ArrowRight size={16}/> View prospect</Link><button className="button button-secondary" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?'Hide details':active?'Manage':'View details'}</button></div>{expanded&&<div style={{borderTop:'1px solid #cbd5e1',marginTop:16,paddingTop:16}}>
    <p>{person?.name} · {row.original.recipient}</p>
    <Link href={'/outreach?id='+encodeURIComponent(row.outreach_id)+'&review=1'}>{row.original.subject}</Link>
    <p>Original sent {date(row.original_sent_at)} · {row.status==='due'?'Next check':'Scheduled'} {date(row.next_at)}</p>
    {row.first_sent_at && <p>Follow-up 1 sent {date(row.first_sent_at)}</p>}
    {row.second_sent_at && <p>Follow-up 2 sent {date(row.second_sent_at)}</p>}
    {stage === 2 && <label>Follow-up 2<textarea className="input" disabled={locked||!active||busy} value={second} onChange={e=>setSecond(e.target.value)}/></label>}
    {stage === 1 && <label>Follow-up 1<textarea className="input" value={first} disabled={locked||!active || row.stage!==1 || busy} onChange={e=>setFirst(e.target.value)}/></label>}
    {active && <div className="email-editor-actions">
      {actionable&&<>
       <button className="button button-secondary" disabled={locked||busy||dirty} onClick={()=>update('generate')}>Generate draft</button>
       <button className="button button-secondary" disabled={locked||busy||!dirty||!(stage===1?first:second).trim()} onClick={()=>update('edit')}>Save changes</button>
       <button className="button button-primary" disabled={locked||busy||dirty||!row.revision_id||(row.approved&&blocked)} onClick={()=>update(row.approved?'send':'approve')}>{row.approved?'Send follow-up':'Approve follow-up'}</button>
      </>}
      {row.send_revision&&<p>Send requested. Refresh for the latest status.</p>}
      <button className="button button-secondary" disabled={locked||busy} onClick={()=>update(row.status==='paused'?'resume':'pause')}>{row.status==='paused'?'Resume':'Pause'}</button>
      <button className="button button-secondary" disabled={locked||busy} onClick={()=>update('cancel')}>Cancel sequence</button></div>}
    {(error || row.last_error) && <p role="alert">{error || row.last_error}</p>}
  </div>}</article>;
}
export default function FollowUps() {
  const [stage,setStage]=useState(1),[filter,setFilter]=useState('All'),[offset,setOffset]=useState(0);
  const actionLock=useRef(false);
  const [locked,setLocked]=useState(false);
  const filters = ['All', 'Due', 'Queued', 'Paused', 'History'];
  const blocked=true;
  const [version,reload]=useState(0),[data,setData]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
  useEffect(()=>{
    if(!liveApiEnabled)return;
    let active=true;setData(null);setError('');
    Promise.all([loadStage(stage, () => active), api('/follow-ups/automation/status')])
      .then(([rows,status])=>{if(!status.delays) throw new Error('Follow-up automation requires the connected backend.');
        if(active)setData({rows,status,stage,version});}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[stage,version]);
  const ready = data?.stage === stage && data?.version === version;
  const visible = ready ? data.rows.filter(row => filter === 'History' ? !isActiveStage(row,stage) && (stage===1 || Number(row.stage)>=2) : isActiveStage(row,stage) && (filter === 'All' || stageStatus(row,stage)===filter)) : [];
  return <div><PageHeader eyebrow="PENDING QUEUES" title="Follow-ups" description="Manage two follow-up stages, review replies and stop sequences when appropriate."
    action={<button className="button button-secondary" onClick={()=>{setOffset(0);reload(v=>v+1);}}>Refresh queues</button>}/>
    <div className="bc-follow-note">
      {blocked&&<p>Sending is locked until a test recipient and Gmail cost policy are authorized.</p>}
      {ready&&<p>{data.status.enabled?'Scheduling enabled':'Scheduling paused'} · {data.status.first??'—'} first follow-ups due. Sequences start after an initial message is submitted.</p>}<p>Review each reminder when due. Approval alone never sends it.</p><p>Only prospects without replies enter the active queue. Sequences stop after a reply, booking or opt-out.</p></div>
    <section className="panel followup-controls">
      <div role="group" aria-label="Follow-up stage">
        {[1,2].map(value => <button key={value} aria-pressed={stage === value}
          onClick={() => {setStage(value); setFilter('All'); setOffset(0);}}>Follow-up {value}</button>)}
      </div>
      <div role="group" aria-label="Filter by status">
        {filters.map(value => <button key={value} aria-pressed={filter === value}
          onClick={() => {setFilter(value); setOffset(0);}}>{value}</button>)}
      </div>
    </section>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{!liveApiEnabled && <p role="status">Passive mode — follow-up data and actions are unavailable.</p>}{liveApiEnabled && !ready && !error && <WorkspaceSkeleton view="follow-ups" part="results"/>}
    {ready && <section className="followup-list">{!visible.length && <div className="panel"><CheckCircle2/><p>{filter === "History" ? "No historical follow-ups." : "No active follow-ups for this stage."}</p></div>}
      {visible.slice(offset, offset+20).map(row=><Sequence blocked={blocked} key={row.id+":"+stage+":"+filter+":"+row.revision_id+":"+row.generation_epoch} stage={stage} row={row} actionLock={actionLock} locked={locked} setLocked={setLocked} changed={message=>{setNotice(message);setOffset(0);reload(v=>v+1);}}/>)}
      {offset>0 && <button onClick={()=>setOffset(offset-20)}>Previous</button>}{offset+20<visible.length && <button onClick={()=>setOffset(offset+20)}>Next</button>}</section>}
  </div>;
}
