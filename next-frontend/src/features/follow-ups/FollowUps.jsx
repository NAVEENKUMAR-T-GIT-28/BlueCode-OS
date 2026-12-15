"use client";
import {useAuth} from "../auth/AuthProvider.jsx";
import WorkspaceSkeleton from "../../shared/components/ui/WorkspaceSkeleton.jsx";
import {useDiscoveryRead} from "../discovery/discovery-api.js";
import {followupPage,activeStage,automationStatus} from "./read-state.mjs";
import {liveApiEnabled} from "../../config/passive.js";
import {generateFollowup} from "./followupRequest.mjs";
import { CalendarClock, CheckCircle2, ArrowRight, Clock, Mail } from "lucide-react";
import { useRef, useState } from "react";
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

function Sequence({ blocked, row, stage, changed, actionLock, locked, setLocked }) {
  const auth=useAuth();
  const actionable = row.status==='due' && row.actionable===true && !row.send_revision;
  const timing = actionable ? 'Ready for review' : row.status==='due' ? 'Next check' : 'Scheduled';
  const [expanded,setExpanded]=useState(false);
  const [first,setFirst]=useState(row.first_body??"");
  const [second,setSecond]=useState(row.final_body||"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const prospect=row.outreach.prospects;
  const person=(prospect.decision_makers||[]).find(c=>c.email?.toLowerCase()===row.original.recipient.toLowerCase());
  const active=activeStage(row,stage);
  const dirty=stage===1?first!==(row.first_body??""):second!==(row.final_body??"");
  async function update(action) {
    if((!liveApiEnabled&&!auth.followupAction)||actionLock.current||(action==='send'&&blocked))return;
    if(!liveApiEnabled&&['send','generate'].includes(action))return;
    if(action==='send'&&!window.confirm('Send this approved follow-up to '+row.original.recipient+'?'))return;
    actionLock.current=true;setLocked(true);
    setBusy(true);setError("");
    try {
      const submit=payload=>api('/follow-ups/'+row.id,{method:'PATCH',body:JSON.stringify(payload)});
      if(auth.followupAction)await auth.followupAction(action,row,stage,stage===1?first:second);
      else if(action==='generate')await generateFollowup(row,stage,submit);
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
       <button className="button button-secondary" disabled={!liveApiEnabled||locked||busy||dirty} onClick={()=>update('generate')}>Generate draft</button>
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
  const auth=useAuth();
  const canChange=liveApiEnabled||typeof auth.followupAction==='function';
  const [stage,setStage]=useState(1),[filter,setFilter]=useState('All'),[offset,setOffset]=useState(0);
  const actionLock=useRef(false);
  const [locked,setLocked]=useState(false);
  const filters = ['All', 'Due', 'Queued', 'Paused', 'History'];
  const blocked=true;
  const [notice,setNotice]=useState('');
  const queue=useDiscoveryRead('/follow-ups?'+new URLSearchParams({stage,view:'all',limit:20,offset}));
  const automation=useDiscoveryRead('/follow-ups/automation/status');
  const page=followupPage(queue.data);
  const status=automationStatus(automation.data);
  const error=queue.error?.message||(queue.data&&!page?'Invalid follow-up page':'');
  const ready=!!page&&!queue.loading&&!error;
  const visible=ready?page.rows.filter(row=>filter==='History'?!activeStage(row,stage)&&(stage===1||Number(row.stage)>=2):activeStage(row,stage)&&(filter==='All'||stageStatus(row,stage)===filter)):[];
  async function refresh(){await Promise.all([queue.retry(),automation.retry()]);}
  return <div><PageHeader eyebrow="PENDING QUEUES" title="Follow-ups" description="Manage two follow-up stages, review replies and stop sequences when appropriate."
    action={<button className="button button-secondary" disabled={!queue.enabled} onClick={refresh}>Refresh queues</button>}/>
    <div className="bc-follow-note">
      {blocked&&<p>Sending is locked until a test recipient and Gmail cost policy are authorized.</p>}
      {status&&!automation.error&&<p>{status.enabled?'Scheduling enabled':'Scheduling paused'} · {status.first??'—'} first follow-ups due. Sequences start after an initial message is submitted.</p>}<p>Review each reminder when due. Approval alone never sends it.</p><p>Only prospects without replies enter the active queue. Sequences stop after a reply, booking or opt-out.</p></div>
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
    {error && <p role="alert">{error} <button onClick={queue.retry}>Retry queue</button></p>}{automation.error&&<p role="alert">Scheduling status unavailable. <button onClick={automation.retry}>Retry status</button></p>}{notice && <p role="status">{notice}</p>}{!queue.enabled && <p role="status">Passive mode — follow-up data and actions are unavailable.</p>}{queue.enabled&&!canChange&&<p role="status">Saved sequences are available. Changes are locked.</p>}{queue.enabled && !ready && !error && <WorkspaceSkeleton view="follow-ups" part="results"/>}
    {ready && <section className="followup-list">{!visible.length && <div className="panel"><CheckCircle2/><p>{filter === "History" ? "No historical follow-ups on this page." : "No matching active follow-ups on this page."}</p></div>}
      {visible.map(row=><Sequence blocked={blocked} key={row.id+":"+stage+":"+filter+":"+row.revision_id+":"+row.generation_epoch} stage={stage} row={row} actionLock={actionLock} locked={locked||!canChange} setLocked={setLocked} changed={message=>{setNotice(message);refresh();}}/>)}
      {offset>0 && <button onClick={()=>setOffset(offset-20)}>Previous</button>}{offset+20<page.total && <button onClick={()=>setOffset(offset+20)}>Next</button>}</section>}
  </div>;
}
