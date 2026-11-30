import { CalendarClock, CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { PageHeader, Pill } from "../components/UI";

const date = value => value ? new Date(value).toLocaleString() : "—";
function stageStatus(row, stage) {
  if (stage === 1 && row.first_sent_at) {
    return row.status === 'replied' && !row.second_sent_at ? 'Replied' : 'Sent';
  }
  if (row.status === 'completed_no_reply') return 'No reply';
  if (row.status === 'replied') return 'Replied';
  if (['paused', 'cancelled'].includes(row.status)) return row.status === 'paused' ? 'Paused' : 'Cancelled';
  return stage === 2 && row.second_sent_at ? 'Sent' : 'Queued';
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

function Sequence({ row, stage, changed }) {
  const [first,setFirst]=useState(row.first_body);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const prospect=row.outreach.prospects;
  const person=prospect.decision_makers.find(c=>c.email?.toLowerCase()===row.original.recipient.toLowerCase());
  const active=['new','waiting','due','paused'].includes(row.status) && (stage === 2 || row.stage === 1);
  async function update(action) {
    setBusy(true);setError("");
    try {
      await api('/follow-ups/'+row.id,{method:'PATCH',body:JSON.stringify({action,
        ...(['edit','approve'].includes(action) && {first_body:first})})});
      changed(action==='approve'?'Follow-up approved for delivery.':'Sequence updated.');
    } catch(e){setError(e.message);} finally {setBusy(false);}
  }
  return <article className="panel"><div className="panel-heading"><h3>{prospect.company}</h3><Pill>{stageStatus(row, stage)}</Pill></div>
    <p>{person?.name} · {row.original.recipient}</p>
    <Link to={'/outreach?id='+row.outreach_id}>{row.original.subject}</Link>
    <p>Original sent {date(row.original_sent_at)} · Scheduled {date(row.next_at)}</p>
    {row.first_sent_at && <p>Follow-up 1 sent {date(row.first_sent_at)}</p>}
    {row.second_sent_at && <p>Follow-up 2 sent {date(row.second_sent_at)}</p>}
    {stage === 1 && <label>Follow-up 1<textarea className="input" value={first} disabled={!active || row.stage!==1 || busy} onChange={e=>setFirst(e.target.value)}/></label>}
    {active && <div className="email-editor-actions">
      {row.stage===1 && <button disabled={busy || !first.trim()} onClick={()=>update('edit')}>Save follow-up</button>}
      {row.stage===1 && !row.approved && ['due','waiting'].includes(row.status) && <button className="button button-primary" disabled={busy || !first.trim()} onClick={()=>update('approve')}>Approve follow-up</button>}
      <button disabled={busy} onClick={()=>update(row.status==='paused'?'resume':'pause')}>{row.status==='paused'?'Resume':'Pause'}</button>
      <button disabled={busy} onClick={()=>update('cancel')}>Cancel sequence</button></div>}
    {(error || row.last_error) && <p role="alert">{error || row.last_error}</p>}
  </article>;
}
export default function FollowUps() {
  const [stage,setStage]=useState(1),[filter,setFilter]=useState('All'),[offset,setOffset]=useState(0);
  const filters = ['All', 'Queued', 'Sent', 'Replied', ...(stage === 2 ? ['No reply'] : [])];
  const [version,reload]=useState(0),[data,setData]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
  useEffect(()=>{
    let active=true;setData(null);setError('');
    Promise.all([loadStage(stage, () => active), api('/follow-ups/automation/status')])
      .then(([rows,status])=>{if(!status.delays) throw new Error('Follow-up automation requires the connected backend.');
        if(active)setData({rows,status,stage});}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[stage,version]);
  const visible = data?.stage === stage ? data.rows.filter(row => filter === 'All' || stageStatus(row, stage) === filter) : [];
  return <div><PageHeader eyebrow="PENDING QUEUES" title="Follow-ups" description="Review one follow-up and track the final reply check."
    action={<button className="button button-secondary" onClick={()=>{setOffset(0);reload(v=>v+1);}}>Refresh queues</button>}/>
    {data && <section className="followup-banner"><CalendarClock/><div><strong>Automation {data.status.enabled?'enabled':'disabled'}</strong>
      <p>First reply check after {data.status.delays[0]}s · Final check after {data.status.delays[1]}s</p>
      <p>Awaiting review: {data.status.first} · Awaiting final check: {data.status.second} · {data.status.completed} completed without reply · {data.status.paused} paused</p>
      <p>Next scheduled check: {date(data.status.next)}</p></div><Pill>{data.status.mode}</Pill></section>}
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
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}{!data && !error && <p>Loading follow-ups…</p>}
    {data?.stage === stage && <section className="followup-list">{!visible.length && <div className="panel"><CheckCircle2/><p>No matching follow-ups.</p></div>}
      {visible.slice(offset, offset+20).map(row=><Sequence key={row.id} stage={stage} row={row} changed={message=>{setNotice(message);setOffset(0);reload(v=>v+1);}}/>)}
      {offset>0 && <button onClick={()=>setOffset(offset-20)}>Previous</button>}{offset+20<visible.length && <button onClick={()=>setOffset(offset+20)}>Next</button>}</section>}
  </div>;
}
