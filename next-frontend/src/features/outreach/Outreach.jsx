"use client";
import WorkspaceSkeleton from "../../shared/components/ui/WorkspaceSkeleton.jsx";
import { LoadingState, StateMessage } from "../../shared/components/ui/AsyncStates.jsx";
import { Mail, Paperclip, CalendarDays, Inbox, FileText, Upload, Send } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import {useSearchParams,usePathname,useRouter} from "next/navigation";
import { api, post, disconnectGmail, startGmailConnection } from "./outreach-api.js";
import {useDiscoveryRead as useFounderRead} from "../discovery/discovery-api.js";
import {liveApiEnabled} from "../../config/passive.js";

import "./outreach-workspace.css";
import MailActivity from "./MailActivity.jsx";
import { PageHeader, Pill } from "../../shared/components/ui/UI.jsx";


import { selectedRecipient, draftRequest, terminalBatch, hasExactApproval } from "./outreachRequest.mjs";

const limit = 25;
const mock = false;
function RequestState({request}) {return request.error?<p role="alert">{request.error.message}</p>:request.loading?<WorkspaceSkeleton view="outreach" part="recipients"/>:null;}

function displayStatus(outreach) {
  const sequence = outreach.followup_sequences;
  if (outreach.status === "sent" && sequence?.status === "completed_no_reply") return "Completed without reply";
  return outreach.status;
}


function Conversation({ record, deliveryBlocked, mailbox, refresh, onSubmission }) {
  const startup={},account={},bookingUrl="";
  const [attachments,setAttachments]=useState(()=>record.attachments ?? []);
  const bookingBody=`Hi ${record.prospects?.person || 'there'},\n\nThank you for your interest. I'd be happy to walk you through ${startup.product || 'our solution'}. Please choose a convenient time for a discovery call: ${bookingUrl || '(configure your booking link in Settings)'}\n\nBest regards,\n${account.name}`;
  const docs = startup.documents || [];
  const [fileError,setFileError]=useState("");
  async function addFiles(event){const files=Array.from(event.target.files);event.target.value="";try{const added=[];for(const f of files){if(f.size>512*1024)throw Error("Additional files must be under 512 KB each.");const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f);});added.push({id:crypto.randomUUID(),name:f.name,size:f.size,type:f.type,dataUrl,category:"Additional attachment"});}setAttachments(a=>[...a,...added]);setFileError("");}catch(e){setFileError(e.message||"Unable to read file");}}
  const reply = mock ? record.outreach_replies?.[0] : null;
  const intent = (mock && record.replyIntent) || (reply?.intent && reply.intent[0].toUpperCase() + reply.intent.slice(1));
  const response = intent === 'Positive' ? bookingBody : intent === 'Neutral' ? `Hi ${record.prospects?.person},\n\nThanks for your reply. I would be happy to share more information about our solution. Please let me know what would be most useful.\n\nBest regards,\n${account.name}` : `Hi ${record.prospects?.person},\n\nThank you for letting me know. I respect your decision and will not send further outreach.\n\nBest regards,\n${account.name}`;
  const [subject, setSubject] = useState(record.subject);
  const [body, setBody] = useState(record.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sendingRef = useRef(false);
  const actionLock = useRef(false);
  const editable = record.outreach_draft_revisions?.some(r=>r.stage===0) && ["draft", "drafted", "needs review"].includes(record.status.toLowerCase());
  const attachmentEditable = mock;
  const dirty = subject !== record.subject || body !== record.body || JSON.stringify(attachments)!==JSON.stringify(record.attachments??[]);
  const revision=record.outreach_draft_revisions?.filter(r=>r.stage===0).sort((a,b)=>b.revision-a.revision)[0];
  const contact={email:revision?.recipient};
  const change=(action,extra={})=>post('/outreach/revisions',{revisionId:revision.id,action,...extra});
  const recipientEmail = contact?.email?.trim() || "";
  const hasValidRecipient = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail);
  const isApproved = /^approved\b/i.test(record.status || "");
  const hasActiveSubmission = record.mail_messages?.some(m => ["SUBMITTED", "SENDING"].includes(m.submission));
  const hasUncertainSubmission = record.mail_messages?.some(m => m.submission === "DELIVERY_UNKNOWN");
  const hasPersistedContent = Boolean(record.subject?.trim() && record.body?.trim());
  const sendBlockReason = deliveryBlocked ? 'Sending is locked until a test recipient and Gmail cost policy are authorized.' : !isApproved
    ? "Approve this draft before sending."
    : !hasExactApproval(record, revision)
      ? "Refresh and approve the current revision before sending."
    : record.draft_provider === "mock"
      ? "Mock drafts cannot be delivered."
    : hasActiveSubmission
      ? "This initial email has already been submitted."
      : hasUncertainSubmission
        ? "Delivery status is uncertain. Check your Gmail Sent folder before trying again."
        : !mailbox?.connected
          ? "Connect Gmail before sending."
          : !hasValidRecipient
            ? "Add a valid decision-maker email address before sending."
            : dirty
              ? "Save and approve your draft changes before sending."
              : !hasPersistedContent
                ? "Approved subject and message body are required."
                : "";
  const canSend = !mock && isApproved && !sendBlockReason;
  const url = "/outreach/" + record.id;
  async function regenerate() {
    const request=await draftRequest([record.id,revision.id]);
    try {
      const saved=await change('regenerate',{outreachId:record.id,requestId:request.id});
      request.complete();
      return saved;
    } catch(err) {
      if(err.code==='DRAFT_GENERATION_FAILED')request.complete();
      throw err;
    }
  }
  async function handleSend() {
    if (busy || actionLock.current || sendingRef.current || !canSend) return;
    if (!window.confirm(`Send this approved email to ${recipientEmail}?`)) return;
    sendingRef.current = true;
    try {
      await run(()=>change('enqueue',{confirm:true}));
    } finally {
      sendingRef.current = false;
    }
  }
  async function run(action) {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await action();
      if (result?.message) onSubmission(result);
      await refresh();
    }
    catch (err) { setError(err.message); }
    finally { actionLock.current = false; setBusy(false); }
  }
  return <section id="prospect-conversation" data-outreach-id={record.id} className="panel email-editor">
    <div className="panel-heading"><div><div className="eyebrow">PROSPECT CONVERSATION</div><h2>{record.prospects?.company}</h2><p>{record.prospects?.person} · {contact?.email || "No recipient email"}</p></div><Pill tone={intent==='Positive'?'green':intent==='Negative'?'low':intent==='Neutral'?'high':'neutral'}>{intent ? 'Reply: '+intent : displayStatus(record)}</Pill></div>
    <section className="bc-conversation-section bc-draft-review"><div className="eyebrow">INITIAL OUTREACH</div><div className="bc-draft-heading"><h3><Mail size={19}/> Initial email</h3><span className="bc-revision-label">{revision ? `Revision ${revision.revision}` : "Revision unavailable"}</span></div>
    <div className="bc-draft-context"><span>Recipient: {recipientEmail || "Unavailable"}</span><span>{editable ? (dirty ? "Unsaved changes" : "Review draft") : displayStatus(record)}</span></div>
    {editable && <p className="bc-review-note">Review the recipient, message and AI-generated claims before approving. Approval does not send email.</p>}
    {editable?<><label>Subject<input className="input" maxLength={200} value={subject} readOnly={!editable} disabled={busy} onChange={e => setSubject(e.target.value)} /></label>
    <label>Message<textarea className="input email-body" rows={8} maxLength={10000} value={body} readOnly={!editable} disabled={busy} onChange={e => setBody(e.target.value)} /></label>
    <details><summary>Preview email{dirty?' · Unsaved changes':''}</summary>
      <p>To · {recipientEmail||'No recipient'}</p><strong>{subject}</strong>
      <p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{body}</p>
    </details></>:<article className="bc-persisted-email"><strong>{record.subject||"Subject unavailable"}</strong><p>{record.body||"Message unavailable"}</p></article>}
    {mock&&<section className="bc-attachments"><h3><Paperclip size={18}/> Attachments for this prospect</h3><p>{mock ? "Select documents from your company profile or upload additional supporting files." : "Email attachments are unavailable for live delivery."}</p>
    {attachmentEditable&&<label className="button button-secondary" style={{display:'inline-flex',cursor:'pointer'}}><Upload size={17}/> Add file<input hidden type="file" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.txt" onChange={addFiles}/></label>}
    {!editable&&<p className="field-help">Attachment preview for a future email; previously sent or approved emails are unchanged.</p>}<h4>Company profile & portfolio documents</h4>{!docs.length&&<p>No documents uploaded in onboarding yet.</p>}{docs.map((doc,i)=><label className="bc-file" key={doc.id||i}><input type="checkbox" disabled={!attachmentEditable} checked={attachments.some(a=>a.id===doc.id)} onChange={e=>setAttachments(a=>e.target.checked?[...a,{id:doc.id,name:doc.name,size:doc.size,type:doc.type,category:doc.category}]:a.filter(x=>x.id!==doc.id))}/><FileText className="bc-file-icon" size={22} aria-hidden="true"/><span className="bc-file-description"><strong>{doc.name}</strong><br/>{doc.category||'Company document'} · {Math.ceil((doc.size||0)/1024)} KB</span></label>)}
    {startup.portfolioUrl&&<p>{startup.portfolioLinkName||"Portfolio"}: <a href={startup.portfolioUrl} target="_blank" rel="noreferrer">{startup.portfolioUrl}</a></p>}
    <strong>Selected for this email ({attachments.length})</strong>{attachments.map((doc,i)=><div className="bc-file" key={doc.id||i}><FileText size={18} className="bc-file-icon"/><span className="bc-file-description">{doc.name}</span>{attachmentEditable&&<button type="button" className="button button-secondary" onClick={()=>setAttachments(a=>a.filter((_,j)=>i!==j))}>Remove</button>}</div>)}{!attachments.length&&<p>No attachments selected.</p>}{fileError&&<p role="alert">{fileError}</p>}</section>}
    <div className="email-editor-actions" aria-busy={busy}>
      {revision&&editable&&<>
       <button className="button button-secondary" disabled={busy||!dirty} onClick={()=>run(()=>change('edit',{subject,body}))}>Save revision</button>
       {!mock&&<button className="button button-secondary" disabled={busy||dirty} onClick={()=>run(regenerate)}>Regenerate draft</button>}
       <button className="button button-primary" disabled={busy||dirty||!hasPersistedContent||!hasValidRecipient} onClick={()=>run(()=>change('approve'))}>Approve revision {revision.revision}</button>
      </>}
      {revision&&['approved','queued'].includes(record.status)&&<button className="button button-secondary" disabled={busy} onClick={()=>run(()=>change('revoke'))}>Revoke approval</button>}
      {!mock && isApproved && <div className="bc-send-review"><strong>Delivery authorization</strong><p>Sending is a separate action for the approved revision.</p>
        <button type="button" className="button button-primary" disabled={busy || !canSend} title={sendBlockReason || undefined} onClick={handleSend}>
          <Send size={16} /> {busy ? "Sending…" : "Send Email"}
        </button>
        {sendBlockReason && <p className="field-help" role="status">{sendBlockReason}</p>}
      </div>}
      {mock && ['approved','queued'].includes(record.status)&&<p role="status">{record.status==='queued'?'Queued for simulated campaign delivery.':'Approved — awaiting required campaign approvals.'} No live email is sent.</p>}
    </div>
    </section>
    {mock && record.outreach_replies?.length > 0 && <><section className="bc-conversation-section"><div className="eyebrow">INCOMING EMAIL</div><h3><Inbox size={19}/> Prospect’s reply</h3><p><strong>From:</strong> {record.prospects?.person} · {contact?.email}</p><p><strong>Subject:</strong> Re: {record.subject}</p><div className="bc-reply">{record.outreach_replies[0].body}</div><p><strong>Reply analysis:</strong> {intent} intent.</p></section><section className="bc-conversation-section"><div className="eyebrow">REPLY RESPONSE DRAFT</div><h3><CalendarDays size={19}/> {intent==='Positive'?'Meeting-booking email':intent==='Neutral'?'Personalized reply':'Closing response'}</h3><p><strong>To:</strong> {contact?.email}</p><p><strong>Subject:</strong> {intent==='Positive'?"Let's schedule a conversation":'Re: '+record.subject}</p><label>Email preview<textarea className="input" rows={8} readOnly value={response}/></label>{intent==='Positive' && <><div className="bc-booking"><strong>{bookingUrl?'Calendly booking link included':'Booking link not configured'}</strong><p>{bookingUrl||'Add your booking URL in Settings.'}</p></div>{mock && !record.bookingLinkSent&&<button className="button button-primary" disabled={busy||!bookingUrl} onClick={()=>run(()=>post(url+'/demo-booking',{}))}>{record.bookingLinkSent?'Booking link shared (preview)':'Share booking link (preview)'}</button>}{record.bookingLinkSent&&<Pill tone="green">Booking link shared (preview)</Pill>}</>}{mock && intent==='Negative'&&<p>Sequence stopped. No further outreach.</p>}{!record.bookingLinkSent&&<button className="button button-secondary" onClick={()=>navigator.clipboard.writeText(response).catch(e=>setError(e.message))}>Copy response</button>}</section></>}
    {!mock&&record.outreach_replies?.length>0&&<p>Replies received · {record.outreach_replies.length}. Review verified messages in Mail activity below.</p>}
    <MailActivity deliveryBlocked={deliveryBlocked} record={record} connected={mailbox?.connected} busy={busy} dirty={dirty} refresh={refresh} run={run}/>
    {error && <p role="alert">{error}</p>}
  </section>;
}

export default function Outreach() {
  const local=false;
  const ready=useFounderRead(local?'/ready':null);
  const deliveryBlocked=true; // Explicit delivery authorization is a separate acceptance gate.
  const [pageNumber,setPageNumber]=useState(1);
  const params = useSearchParams();
  const router=useRouter(), pathname=usePathname();
  const setParams=value=>{const query=new URLSearchParams(value).toString();router.push(pathname+(query?"?"+query:""),{scroll:false});};
  const target=params.get('contactId')&&params.get('prospectId');
  const leads=useFounderRead(target?'/prospects/'+encodeURIComponent(target)+'/decision-makers?'+new URLSearchParams({icpId:params.get('icpId')||''}):'/decision-makers?page='+pageNumber);
  const focused=target&&leads.data?.items[0];
  const recipient=selectedRecipient(focused,params);
  const [selection,select]=useState({});
  const selected=target?(recipient?{[target]:recipient}:{}):selection;
  const [generating,generate]=useState(false);
  const generationLock=useRef(false);
  const [instructions,setInstructions]=useState('');
  async function createDrafts(){
   if(!liveApiEnabled||generationLock.current||!Object.keys(selected).length)return;
   generationLock.current=true;
   generate(true);setError('');
   try{
    const selections=Object.values(selected);
    const request=await draftRequest([selections,instructions]);
    const batch=await post('/outreach/generate',{selections,instructions,requestKey:request.id});
    const saved=Array.isArray(batch?.items)?batch.items.filter(x=>x?.id):[];
    if(!terminalBatch(batch,selections.length)){
      setError(saved.length+' of '+selections.length+' saved. Retry the same selection to resume. Unconfirmed items remain on hold.');
      setVersion(v=>v+1);
      return;
    }
    request.complete();
    if(saved.length){setParams({id:saved[0].id});setGenerationOpen(false);}
    if(saved.length!==selections.length)setError(saved.length+' of '+selections.length+' drafts saved. Check history before retrying.');
    select({});setVersion(v=>v+1);
   }catch(e){setError(e.message);}finally{generationLock.current=false;generate(false);}
  }

  const [generationOpen,setGenerationOpen]=useState(!!target);
  const generationDialog=useRef(null);
  const generationTrigger=useRef(null);
  useEffect(()=>{if(target)setGenerationOpen(true);},[target,params.get('contactId')]);
  useEffect(()=>{
    const dialog=generationDialog.current;
    if(generationOpen&&!dialog.open)dialog.showModal();
    if(!generationOpen&&dialog.open){dialog.close();generationTrigger.current?.focus();}
  },[generationOpen]);
  function closeGeneration(){if(!generationLock.current)setGenerationOpen(false);}
  const [search,setSearch]=useState("");
  const [offset, setOffset] = useState(0);
  const [listing,setListing]=useState(true);
  const [listError,setListError]=useState('');
  const [detailError,setDetailError]=useState('');
  const [page, setPage] = useState({outreach:[], total:0});
  const [version, setVersion] = useState(0);
  const [detail, setDetail] = useState(null);
  const record = detail?.version === version ? detail.record : null;
  const [mailbox, setMailbox] = useState(null);
  const [connecting,setConnecting]=useState(false);
  async function connect(){
    if(connecting)return;
    setConnecting(true);
    try{await startGmailConnection();}
    catch(e){setError(e.message);setConnecting(false);}
  }
  const [disconnecting, setDisconnecting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState("");
  const requestedProspect = params.get("prospectId") || params.get("prospect");
  const id = params.get("id") || page.outreach[0]?.id;
  useEffect(()=>{if(!liveApiEnabled)return;api('/mail/auth/status').then(setMailbox).catch(e=>setError(e.message));},[]);
  useEffect(() => {
    if(!liveApiEnabled){setListing(false);return;}
    let active = true;
    setListing(true);setListError('');
    api("/outreach?"+new URLSearchParams({limit,offset,...(requestedProspect?{prospect_id:requestedProspect}:{})})).then(value => { if (active) setPage(value); })
      .catch(e => { if (active) setListError(e.message); })
      .finally(()=>{if(active)setListing(false);});
    return () => { active = false; };
  }, [offset, version, requestedProspect]);
  useEffect(() => {
    if(!liveApiEnabled)return;
    let active = true;
    setDetailError('');
    if (id) api("/outreach/" + encodeURIComponent(id)).then(value => { if (active) setDetail({version, record:value.outreach}); })
      .catch(e => { if (active) setDetailError(e.message); });
    return () => { active = false; };
  }, [id, version]);
  function paginate(next) { setDetail(null); setPage({outreach:[],total:page.total}); setParams(requestedProspect?{prospectId:requestedProspect}:{}); setOffset(next); }
  async function disconnect() {
    if (!window.confirm("Disconnect Gmail and revoke project access? Reconnecting requires support review.")) return;
    setDisconnecting(true);
    setError("");
    try {
      await disconnectGmail();
      setMailbox(current => ({ ...current, connected: false, email: null }));
    } catch (e) { setError(e.message); }
    finally { setDisconnecting(false); }
  }
  return <div className="bc-outreach-workspace"><PageHeader eyebrow="SALES ENGAGEMENT" title="Outreach" description="Review drafts, send approved emails, and track conversations."
    action={<div className="email-editor-actions">
    <button type="button" className="button button-primary" ref={generationTrigger} aria-haspopup="dialog" aria-expanded={generationOpen} aria-controls="outreach-generation" onClick={()=>setGenerationOpen(true)}>Generate drafts</button>
</div>}/>
    {!liveApiEnabled&&<p role="status">Passive mode — outreach and Gmail operations are disabled.</p>}
    <p className="field-help">Campaign scheduling is unavailable. Each draft requires individual approval and send authorization.</p>
    {deliveryBlocked&&<p role="status">Local delivery, replies and Gmail synchronization are locked.</p>}
    <details className="panel bc-mailbox-panel">
      <summary><strong>Gmail mailbox</strong><span>{!liveApiEnabled?'Passive review':!mailbox?'Status unavailable':mailbox.connected?'Connected':mailbox.status==='reauthorization_required'?'Reauthorization required':'Not connected'}</span></summary>
      <div className="bc-mailbox-content">
        {mailbox?.connected && <p>{mailbox.email || 'Mailbox address unavailable'}</p>}
        <p className="field-help">Gmail submission is not confirmation of delivery.</p>
        <div className="email-editor-actions"><Link href="/settings">Manage Gmail</Link>
        {mailbox?.connected && <button type="button" className="button button-secondary" disabled={!liveApiEnabled||disconnecting||connecting} onClick={disconnect}>{disconnecting?'Disconnecting…':'Disconnect Gmail'}</button>}
      {mailbox?.configured && !mailbox.connected && !mailbox.status?.startsWith('revocation_') && <button className="button button-primary" disabled={connecting} onClick={connect}>{connecting?'Connecting…':mailbox.status==='reauthorization_required'?'Reconnect Gmail':'Connect Gmail'}</button>}
        </div>
      </div>
    </details>
    <dialog ref={generationDialog} id="outreach-generation" aria-labelledby="generation-title" className="panel email-editor bc-generation-panel" onCancel={e=>{e.preventDefault();closeGeneration();}}>
     <div className="bc-generation-heading"><h2 id="generation-title">Generate outreach drafts</h2><button type="button" className="button button-secondary" disabled={generating} onClick={closeGeneration}>Close</button></div>
     <p className="field-help">Generation creates drafts only. No email is sent.</p>
     <div className="panel-heading"><h2>Qualified prospects</h2><Pill>{Object.keys(selected).length} / 10</Pill></div>
     {target&&<p><Link href="/outreach">Choose other recipients</Link></p>}
     {target&&!leads.loading&&!recipient?<p role="alert">This contact is no longer available for that qualification or could not be verified. <Link href="/decision-makers">Review contacts</Link></p>:<RequestState request={leads}/>}
     {(!target||recipient)&&leads.data?.items.map(row=><label key={row.id}>{row.company} · {row.mode==='full'?'Qualified':'Provisional fit'}
      <select className="input" disabled={!!target||generating||(!selected[row.id]&&Object.keys(selected).length>=10)} value={selected[row.id]?.contactId||''} onChange={e=>{
       const next={...selected};
       if(e.target.value)next[row.id]={evaluationId:row.evaluation_id,contactId:e.target.value};else delete next[row.id];
       select(next);
      }}><option value="">Select a recipient</option>{row.contacts.map(c=><option key={c.id} value={c.id}>{c.name} · {c.email}</option>)}</select>
     </label>)}
       {!target&&leads.data&&!leads.data.items.length&&<p>No eligible contacts on this page. <Link href="/decision-makers">Review decision makers</Link></p>}
     <label>Instructions<textarea className="input" maxLength={1500} disabled={generating} value={instructions} onChange={e=>setInstructions(e.target.value)}/></label>
     {error&&<p role="alert">{error}</p>}
     <div className="email-editor-actions">
      <button className="button button-secondary" disabled={generating||!!target||pageNumber<=1} onClick={()=>setPageNumber(pageNumber-1)}>Previous</button>
      <button className="button button-secondary" disabled={generating||!!target||!leads.data||pageNumber*leads.data.limit>=leads.data.total} onClick={()=>setPageNumber(pageNumber+1)}>Next</button>
      <button className="button button-primary" disabled={!liveApiEnabled||generating||!Object.keys(selected).length||mock} onClick={createDrafts}>{generating?'Generating…':'Generate drafts'}</button>
     </div>
    </dialog>

    {error && <p role="alert">{error}</p>}
    <div className="outreach-layout"><section className="panel draft-list-panel">
      <div className="panel-heading"><div><h2>Prospect conversations</h2><p>{listing||listError?null:page.total+" conversations"} {requestedProspect&&<Link href="/outreach">Show all</Link>}</p></div></div>
      <label className="bc-conversation-search">Search this page<input className="input" type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Company or subject"/></label>
      {page.outreach.filter(o=>[o.company,o.subject].some(v=>String(v??"").toLowerCase().includes(search.trim().toLowerCase()))).map(o => <button key={o.id} aria-current={o.id===id?"true":undefined} className={"draft-list-item " + (o.id === id ? "draft-selected" : "")} onClick={() => setParams({id:o.id})}>
        <div className="draft-list-copy"><strong>{o.company}</strong><span>{o.subject}</span><span>{o.replyIntent ? "Reply received · "+o.replyIntent : displayStatus(o)}</span></div><Pill>{displayStatus(o)}</Pill></button>)}
      {!listing&&!listError&&search.trim()&&page.outreach.length>0&&!page.outreach.some(o=>[o.company,o.subject].some(v=>String(v??"").toLowerCase().includes(search.trim().toLowerCase())))&&<p role="status">No matches on this page.</p>}
      {listing?<WorkspaceSkeleton view="outreach" part="list"/>:listError?<p role="alert">{listError} <button onClick={()=>setVersion(v=>v+1)}>Retry</button></p>:!page.total&&<StateMessage title="No prospect conversations yet" detail="Saved conversations will appear here."/>}
      {offset > 0 && <button className="button button-secondary" onClick={() => paginate(offset-limit)}>Previous</button>}
      {offset+limit < page.total && <button className="button button-secondary" onClick={() => paginate(offset+limit)}>Next</button>}

    </section>
    {id&&record?.id!==id&&(detailError?<p role="alert">{detailError} <button onClick={()=>setVersion(v=>v+1)}>Retry conversation</button></p>:<WorkspaceSkeleton view="outreach" part="detail"/>)}
    {id && record?.id === id && <Conversation deliveryBlocked={deliveryBlocked} key={record.id + record.status + version + (record.outreach_draft_revisions?.filter(r=>r.stage===0).map(r=>r.id).sort().join('')??'')} record={record} mailbox={mailbox} refresh={() => setVersion(v => v+1)}
      onSubmission={({synced, message}) => setNotice({id, text: synced ? "" : message.submission === "SUBMITTED"
        ? "Gmail accepted the email."
        : message.submission === "SEND_FAILED"
          ? "Gmail rejected the email. Check mailbox permissions and recipient address before trying again."
          : message.submission === "DELIVERY_UNKNOWN"
            ? "Submission status is uncertain. Check your Gmail Sent folder before trying again."
            : "Submission status: " + message.submission})}/>}
    </div>{notice?.id === id && notice?.text && <p role="status">{notice.text}</p>}</div>;
}
