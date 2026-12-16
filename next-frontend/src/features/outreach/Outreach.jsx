"use client";
import {sampleEvidence} from '../demo.mjs';
import {canSearch} from '../discovery/discoveryProfiles.mjs';
import WorkspaceSkeleton from "../../shared/components/ui/WorkspaceSkeleton.jsx";
import { LoadingState, StateMessage } from "../../shared/components/ui/AsyncStates.jsx";
import { Mail, Paperclip, CalendarDays, Inbox, FileText, Upload, Send } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import {useSearchParams,usePathname,useRouter} from "next/navigation";
import { api, post, disconnectGmail, startGmailConnection } from "./outreach-api.js";
import {useDiscoveryRead as useFounderRead} from "../discovery/discovery-api.js";
import {useAuth} from "../auth/AuthProvider.jsx";
import {liveApiEnabled} from "../../config/passive.js";

import "./outreach-workspace.css";
import MailActivity from "./MailActivity.jsx";
import { PageHeader, Pill } from "../../shared/components/ui/UI.jsx";


import {outreachPage,outreachRecord} from "./read-state.mjs";
import { selectedRecipient, draftRequest, terminalBatch, hasExactApproval, matchesControlledRecipient } from "./outreachRequest.mjs";

const limit = 25;
const mock = false;
function RequestState({request}) {return request.error?<p role="alert">{request.error.message}</p>:request.loading?<WorkspaceSkeleton view="outreach" part="recipients"/>:null;}

function displayStatus(outreach) {
  const sequence = outreach.followup_sequences;
  if (outreach.status === "sent" && sequence?.status === "completed_no_reply") return "Completed without reply";
  return outreach.status;
}


function Conversation({ record, testRecipient, deliveryBlocked, mailbox, refresh, onSubmission }) {
  const auth=useAuth();
  const revisionWritable=typeof auth.outreachAction==="function"&&!auth.passive;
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
  const editable = revisionWritable && record.outreach_draft_revisions?.some(r=>r.stage===0) && ["draft", "drafted", "needs review"].includes(record.status.toLowerCase());
  const attachmentEditable = mock;
  const dirty = subject !== record.subject || body !== record.body || JSON.stringify(attachments)!==JSON.stringify(record.attachments??[]);
  const revision=record.outreach_draft_revisions?.filter(r=>r.stage===0).sort((a,b)=>b.revision-a.revision)[0];
  const contact={email:revision?.recipient};
  const change=(action,extra={})=>auth.outreachAction(action,record,revision,extra);
  const recipientEmail = contact?.email?.trim() || "";
  const hasValidRecipient = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail);
  const isApproved = /^approved\b/i.test(record.status || "");
  const hasActiveSubmission = record.mail_messages?.some(m => ["SUBMITTED", "SENDING"].includes(m.submission));
  const hasUncertainSubmission = record.mail_messages?.some(m => m.submission === "DELIVERY_UNKNOWN");
  const hasPersistedContent = Boolean(record.subject?.trim() && record.body?.trim());
  const sendBlockReason = deliveryBlocked ? 'Save a controlled test address before sending.' :
    (testRecipient?.recipientId!==record.decision_maker_id||testRecipient?.evaluation?.id!==revision?.context_snapshot?.evaluation||testRecipient?.address!==recipientEmail.toLowerCase())?'The exact approved recipient must match the test address. No redirection.': !isApproved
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
      await run(()=>post('/outreach/revisions',{action:'enqueue',revisionId:revision.id,confirm:true,
        testRecipient:testRecipient.address,recipientId:testRecipient.recipientId}));
    } finally {
      sendingRef.current = false;
    }
  }
  async function run(action) {
    if (!revisionWritable || actionLock.current) return;
    actionLock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await action();
      if (result?.message) onSubmission(result);
      try{await refresh();}catch{setError("Action confirmed; reload conversation before further changes.");}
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
       {!mock&&<button className="button button-secondary" disabled={true} onClick={()=>run(regenerate)}>Regenerate draft</button>}
       <button className="button button-primary" disabled={busy||dirty||!hasPersistedContent||!hasValidRecipient} onClick={()=>run(()=>change('approve'))}>Approve revision {revision.revision}</button>
      </>}
      {!mock && isApproved && <div className="bc-send-review"><strong>Delivery authorization</strong><p>Sending is a separate action for the approved revision.</p>
        <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}>
        {revisionWritable&&revision&&record.status==='approved'&&<button type="button" className="button button-secondary" style={{flex:'0 0 auto',width:'auto',minHeight:44}} disabled={busy} onClick={()=>run(()=>change('revoke'))}>Revoke approval</button>}
        <button type="button" style={{flex:'0 0 auto',width:'auto'}} className="button button-primary" disabled={busy || !canSend} title={sendBlockReason || undefined} onClick={handleSend}>
          <Send size={16} /> {busy ? "Sending…" : "Send Email"}
        </button>
        </div>
        {sendBlockReason && <p className="field-help" role="status">{sendBlockReason}</p>}
      </div>}
      {mock && ['approved','queued'].includes(record.status)&&<p role="status">{record.status==='queued'?'Queued for simulated campaign delivery.':'Approved — awaiting required campaign approvals.'} No live email is sent.</p>}
    </div>
    </section>
    {mock && record.outreach_replies?.length > 0 && <><section className="bc-conversation-section"><div className="eyebrow">INCOMING EMAIL</div><h3><Inbox size={19}/> Prospect’s reply</h3><p><strong>From:</strong> {record.prospects?.person} · {contact?.email}</p><p><strong>Subject:</strong> Re: {record.subject}</p><div className="bc-reply">{record.outreach_replies[0].body}</div><p><strong>Reply analysis:</strong> {intent} intent.</p></section><section className="bc-conversation-section"><div className="eyebrow">REPLY RESPONSE DRAFT</div><h3><CalendarDays size={19}/> {intent==='Positive'?'Meeting-booking email':intent==='Neutral'?'Personalized reply':'Closing response'}</h3><p><strong>To:</strong> {contact?.email}</p><p><strong>Subject:</strong> {intent==='Positive'?"Let's schedule a conversation":'Re: '+record.subject}</p><label>Email preview<textarea className="input" rows={8} readOnly value={response}/></label>{intent==='Positive' && <><div className="bc-booking"><strong>{bookingUrl?'Calendly booking link included':'Booking link not configured'}</strong><p>{bookingUrl||'Add your booking URL in Settings.'}</p></div>{mock && !record.bookingLinkSent&&<button className="button button-primary" disabled={busy||!bookingUrl} onClick={()=>run(()=>post(url+'/demo-booking',{}))}>{record.bookingLinkSent?'Booking link shared (preview)':'Share booking link (preview)'}</button>}{record.bookingLinkSent&&<Pill tone="green">Booking link shared (preview)</Pill>}</>}{mock && intent==='Negative'&&<p>Sequence stopped. No further outreach.</p>}{!record.bookingLinkSent&&<button className="button button-secondary" onClick={()=>navigator.clipboard.writeText(response).catch(e=>setError(e.message))}>Copy response</button>}</section></>}
    {!mock&&record.outreach_replies?.length>0&&<p>Replies received · {record.outreach_replies.length}. Review verified messages in Mail activity below.</p>}
    <MailActivity deliveryBlocked={deliveryBlocked || !revisionWritable || !liveApiEnabled || mock || record.draft_provider === "mock" || testRecipient?.recipientId !== record.decision_maker_id || testRecipient?.evaluation?.id !== revision?.context_snapshot?.evaluation || !revision?.approved_at || testRecipient?.address !== recipientEmail.toLowerCase()} authorizedRecipient={testRecipient?.address} record={record} connected={mailbox?.connected} busy={busy} dirty={dirty} refresh={refresh} run={run}/>
    {error && <p role="alert">{error}</p>}
  </section>;
}

export default function Outreach() {
  const local=liveApiEnabled;
  const ready=useFounderRead(local?'/ready':null);
  const [address,setAddress]=useState('');
  const [formRecipient,setFormRecipient]=useState(null);
  const [restoredRecipient,setRestoredRecipient]=useState(null);
  const [savingRecipient,setSavingRecipient]=useState(false);
  const meeting=local&&ready.data?.localProviders?.development===true;
  const profiles=useFounderRead(meeting?'/icp/profiles':null);
  const [testIcp,setTestIcp]=useState('');
  const [facts,setFacts]=useState({});
  const [testRole,setTestRole]=useState('');
  const approved=(profiles.data?.items??[]).filter(canSearch);
  const profile=approved.find(p=>p.id+'@'+p.approved_at===testIcp);
  function fillSample(p=profile){
    const values=p?sampleEvidence(p):{};delete values.sourceUrl;setFacts(values);
  }
  function newTestRecipient(){
    setAddress('');setFormRecipient(null);fillSample();setError('');
  }
  const hasEvidence=Object.values(facts).some(value=>typeof value==='string'&&value.trim());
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
  const [pendingSelection,setPendingSelection]=useState(null);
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
      if(selections.length===1&&batch?.status==='generating')setPendingSelection(selections[0]);
      await refresh();
      return;
    }
    request.complete();
    if(saved.length){setParams({id:saved[0].id});setGenerationOpen(false);}
    if(saved.length!==selections.length)setError(saved.length+' of '+selections.length+' drafts saved. Check history before retrying.');
    select({});await refresh();
   }catch(e){setError(e.message);}finally{generationLock.current=false;generate(false);}
  }

  const [generationOpen,setGenerationOpen]=useState(false);
  const handledTarget=useRef(null);
  const generationDialog=useRef(null);
  const generationTrigger=useRef(null);
  useEffect(()=>{
    const dialog=generationDialog.current;
    if(generationOpen&&!dialog.open)dialog.showModal();
    if(!generationOpen&&dialog.open){dialog.close();generationTrigger.current?.focus();}
  },[generationOpen]);
  function closeGeneration(){if(!generationLock.current)setGenerationOpen(false);}
  const [search,setSearch]=useState("");
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const [connecting,setConnecting]=useState(false);
  const [disconnecting,setDisconnecting]=useState(false);
  const [notice,setNotice]=useState(null);
  const [error,setError]=useState('');
  const requestedProspect = params.get("prospectId") || params.get("prospect");
  const list=useFounderRead('/outreach?'+new URLSearchParams({limit,offset,...(requestedProspect?{prospect_id:requestedProspect}:{})}));
  const page=outreachPage(list.data);
  const listing=list.loading;
  const listError=list.error?.message|| (list.data&&!page.valid?'Invalid conversation list':'');
  const id=params.get('id')||page.outreach[0]?.id;
  const detail=useFounderRead(id?'/outreach/'+encodeURIComponent(id):null);
  const record=detail.error?null:outreachRecord(detail.data,id);
  const detailError=detail.error?.message||(detail.data&&!record?'Conversation identity mismatch':'');
  // Wait for the scoped conversation list before opening generation.
  useEffect(()=>{
    if(!target){handledTarget.current=null;return;}
    const key=params.toString();
    if(handledTarget.current===key||listing||listError||!page.valid||!list.data)return;
    if(page.total>0){
      if(!record)return;
      const rev=record.outreach_draft_revisions?.filter(r=>r.stage===0).sort((a,b)=>b.revision-a.revision)[0];
      if(record.decision_maker_id!==params.get('contactId')||rev?.context_snapshot?.evaluation!==params.get('evaluationId')){
        handledTarget.current=key;setError('An existing conversation was found. Review it before generating another draft.');return;
      }
      handledTarget.current=key;setGenerationOpen(false);
      router.replace(pathname+'?'+new URLSearchParams({id:record.id}),{scroll:false});return;
    }
    handledTarget.current=key;setGenerationOpen(true);
  },[target,params,listing,listError,page.valid,page.total,list.data,record,router,pathname]);
  // Recover authorization from the server, never from an email address alone.
  const initialRevision=record?.outreach_draft_revisions?.filter(r=>r.stage===0).sort((a,b)=>b.revision-a.revision)[0];
  const recoveryAddress=initialRevision?.recipient?.trim().toLowerCase();
  const recoveryRevision=initialRevision?.context_snapshot?.icpRevision;
  const recoveryProfile=approved.find(p=>p.approved_at===recoveryRevision && (!params.get('icpId')||p.id===params.get('icpId')));
  const recoveryContact=record?.decision_maker_id;
  const recoveryEvaluation=initialRevision?.context_snapshot?.evaluation;
  const recoveryProfileId=recoveryProfile?.id;
  const recoveryKey=meeting&&record?.id&&recoveryAddress&&recoveryProfileId&&recoveryRevision&&recoveryContact&&recoveryEvaluation&&
    initialRevision?.context_snapshot?.domain?.endsWith('.invalid')
    ?JSON.stringify([record.id,recoveryContact,recoveryAddress,recoveryProfileId,recoveryRevision,recoveryEvaluation]):null;
  const matchingFormRecipient=recoveryKey&&profile?.id===recoveryProfileId&&profile?.approved_at===recoveryRevision&&
    matchesControlledRecipient(formRecipient,recoveryContact,recoveryAddress,recoveryEvaluation)?formRecipient:null;
  // Conversation authorization is independent of the editable new-recipient form.
  const testRecipient=matchingFormRecipient||(recoveryKey&&restoredRecipient?.key===recoveryKey?restoredRecipient.recipient:null);
  const deliveryBlocked=!meeting||!testRecipient;
  useEffect(()=>{
    if(!recoveryKey||matchingFormRecipient)return;
    let active=true;
    post('/outreach/test-recipient',{address:recoveryAddress,icpId:recoveryProfileId,revision:recoveryRevision,statusOnly:true}).then(saved=>{
      if(!active)return;
      if(!matchesControlledRecipient(saved,recoveryContact,recoveryAddress,recoveryEvaluation))throw Error('Controlled recipient authorization could not be restored.');
      setRestoredRecipient({key:recoveryKey,recipient:saved});
    }).catch(e=>{if(active)setRestoredRecipient({key:recoveryKey,recipient:null,error:e.message});});
    return ()=>{active=false;};
  },[recoveryKey,recoveryAddress,recoveryProfileId,recoveryRevision,recoveryContact,recoveryEvaluation,matchingFormRecipient]);
  useEffect(()=>{
    if(!pendingSelection)return;
    const rev=record?.outreach_draft_revisions?.find(r=>r.stage===0&&r.context_snapshot?.evaluation===pendingSelection.evaluationId);
    if(rev&&record.decision_maker_id===pendingSelection.contactId){
      setPendingSelection(null);setGenerationOpen(false);setError('');setParams({id:record.id});return;
    }
    const timer=setInterval(()=>{list.retry();if(id)detail.retry();},10000);
    const stop=setTimeout(()=>{setPendingSelection(null);setError('Generation status not confirmed. Review saved conversations before retrying.');},120000);
    return ()=>{clearInterval(timer);clearTimeout(stop);};
  },[pendingSelection,record?.id,record?.outreach_draft_revisions?.length,id]);
  const mailboxRequest=useFounderRead('/mail/auth/status');
  const mailbox=mailboxRequest.error?null:mailboxRequest.data;
  async function refresh(){await Promise.all([list.retry(),detail.retry()]);setVersion(v=>v+1);}
  async function connect(){if(!liveApiEnabled||connecting)return;setConnecting(true);try{await startGmailConnection();}catch(e){setError(e.message);}finally{setConnecting(false);}}
  function paginate(next){setParams(requestedProspect?{prospectId:requestedProspect}:{});setOffset(next);}
  async function disconnect() {
    if (!liveApiEnabled) return;
    if (!window.confirm("Disconnect Gmail and revoke project access? Reconnecting requires support review.")) return;
    setDisconnecting(true);
    setError("");
    try {
      await disconnectGmail();
      await mailboxRequest.retry();
    } catch (e) { setError(e.message); }
    finally { setDisconnecting(false); }
  }
  return <div className="bc-outreach-workspace"><PageHeader eyebrow="SALES ENGAGEMENT" title="Outreach" description="Review drafts, send approved emails, and track conversations."
    action={<div className="email-editor-actions">
    <button type="button" className="button button-primary" ref={generationTrigger} aria-haspopup="dialog" aria-expanded={generationOpen} aria-controls="outreach-generation" onClick={()=>setGenerationOpen(true)}>Generate drafts</button>
</div>}/>
    {!liveApiEnabled&&<p role="status">{list.enabled?"Saved conversations are available. Delivery and Gmail operations are locked.":"Outreach and Gmail operations are unavailable."}</p>}
    <p className="field-help">Campaign scheduling is unavailable. Each draft requires individual approval and send authorization.</p>
    {meeting?<form className="panel" onSubmit={async e=>{
      e.preventDefault();
      if(savingRecipient||formRecipient||!profile||!testRole||!hasEvidence||!window.confirm('Prepare a synthetic contact for '+address+' and evaluate against '+profile.name+'? AI and qualification usage applies. No email will be sent.'))return;
      setSavingRecipient(true);setError('');
      try{
       const saved=await post('/outreach/test-recipient',{address,icpId:profile.id,revision:profile.approved_at,role:testRole,evidence:facts,confirm:true});
       if(!saved?.recipientId||saved.address!==address.trim().toLowerCase())throw Error('Save unconfirmed.');
       setFormRecipient(saved);setTestRole(saved.role||testRole);leads.retry();
      }catch(e){setError(e.message);}finally{setSavingRecipient(false);}
    }}>
     <label>Controlled test recipient<input type="email" className="input" required disabled={savingRecipient} value={address} onChange={e=>{setAddress(e.target.value);if(formRecipient)fillSample();setFormRecipient(null);setError('');}}/></label>
     <label>Approved ICP for synthetic testing<select className="input" required disabled={savingRecipient} value={testIcp} onChange={e=>{
       setFormRecipient(null);setTestIcp(e.target.value);setError('');
       const p=approved.find(p=>p.id+'@'+p.approved_at===e.target.value);
       setTestRole(p?.roles?.includes('CEO')?'CEO':p?.roles?.[0]||'');
       fillSample(p??null);
     }}><option value="">Choose an approved ICP</option>{approved.map(p=><option key={p.id} value={p.id+'@'+p.approved_at}>{p.name}</option>)}</select></label>
     {profile&&<label>Exact decision maker role<select className="input" required value={testRole} disabled={savingRecipient||!!formRecipient} onChange={e=>setTestRole(e.target.value)}>{(profile.roles??[]).map(role=><option key={role} value={role}>{role}</option>)}</select></label>}
     {formRecipient?.role&&<p>Saved contact role: {formRecipient.role}</p>}
     {profiles.error&&<p role="alert">{profiles.error.message}</p>}
     {profile&&!formRecipient&&<fieldset disabled={savingRecipient}><legend>Synthetic evidence · editable until submitted</legend>
       <button type="button" className="button button-secondary" disabled={savingRecipient} onClick={()=>fillSample()}>Fill sample evidence</button>
       {Object.entries({industry:'Industry',location:'Country',company_size:'Employee band',company_type:'Company type',description:'Description'}).map(([key,label])=><label key={key}>{label}
        {key==='description'?<textarea className="input" rows={5} value={facts[key]??''} maxLength={1180} onChange={e=>setFacts({...facts,[key]:e.target.value})}/>:<input className="input" value={facts[key]??''} maxLength={200} onChange={e=>setFacts({...facts,[key]:e.target.value})}/>}</label>)}
     </fieldset>}
     {formRecipient&&<p className="field-help">Saved evidence is frozen for this address and ICP revision. Review it in Prospects or start a new test recipient.</p>}
     <button type="button" className="button button-secondary" disabled={savingRecipient} onClick={newTestRecipient}>New test recipient</button>
     <button className="button button-secondary" disabled={savingRecipient||!profile||!testRole||!hasEvidence||!!formRecipient}>Prepare test recipient and evaluate</button>
     <button type="button" className="button button-secondary" disabled={savingRecipient||!profile||!address.trim()} onClick={async()=>{
       setSavingRecipient(true);setError('');
       try{const saved=await post('/outreach/test-recipient',{address,icpId:profile.id,revision:profile.approved_at,statusOnly:true});
        if(!saved?.recipientId||saved.address!==address.trim().toLowerCase())throw Error('Lookup unconfirmed.');
        setFormRecipient(saved);setTestRole(saved.role||testRole);leads.retry();
       }catch(e){setError(e.message);}finally{setSavingRecipient(false);}
     }}>Load existing recipient status</button>
     {formRecipient?.status&&<p role="status">Job: {formRecipient.status}{formRecipient.jobReason?' · '+formRecipient.jobReason:''}{formRecipient.evaluation?.status?' · Evaluation: '+formRecipient.evaluation.status:''}{formRecipient.evaluation?.reason?' · '+formRecipient.evaluation.reason:''}</p>}
     {formRecipient?.evaluation?.status==='qualified'&&profile&&<button type="button" className="button button-primary" onClick={()=>{setInstructions('Controlled development test only. Write a short email about BlueCode OS and ask the recipient to reply Received. Do not claim verified company facts.');setParams({prospectId:formRecipient.prospectId,contactId:formRecipient.recipientId,icpId:profile.id,evaluationId:formRecipient.evaluation.id});}}>Generate test outreach draft</button>}
     {formRecipient&&<p><Link href={'/prospects?icpId='+profile?.id}>Check qualification in Prospects</Link> · <button type="button" onClick={()=>leads.retry()}>Refresh eligible recipients</button></p>}
     <p role="status">{formRecipient?'Synthetic contact saved. ':''}Delivery requires a matching eligible, approved draft. This does not redirect mail.</p>
    </form>:<p role="status">Delivery and replies are locked.</p>}
    <details className="panel bc-mailbox-panel">
      <summary><strong>Gmail mailbox</strong><span>{!mailboxRequest.enabled?'Status unavailable':!mailbox?'Status unavailable':mailbox.connected?'Connected':mailbox.status==='reauthorization_required'?'Reauthorization required':'Not connected'}</span></summary>
      <div className="bc-mailbox-content">
        {mailboxRequest.error&&<p role="alert">Mailbox status unavailable. <button onClick={mailboxRequest.retry}>Retry</button></p>}
        {mailbox?.connected && <p>{mailbox.email || 'Mailbox address unavailable'}</p>}
        <p className="field-help">Gmail submission is not confirmation of delivery.</p>
        <div className="email-editor-actions"><Link href="/settings">Manage Gmail</Link>
        {mailbox?.connected && <button type="button" className="button button-secondary" disabled={!liveApiEnabled||disconnecting||connecting} onClick={disconnect}>{disconnecting?'Disconnecting…':'Disconnect Gmail'}</button>}
      {mailbox?.configured && !mailbox.connected && !mailbox.status?.startsWith('revocation_') && <button className="button button-primary" disabled={!liveApiEnabled||connecting} onClick={connect}>{connecting?'Connecting…':mailbox.status==='reauthorization_required'?'Reconnect Gmail':'Connect Gmail'}</button>}
        </div>
      </div>
    </details>
    <dialog ref={generationDialog} id="outreach-generation" aria-labelledby="generation-title" className="panel email-editor bc-generation-panel" style={{inset:0,margin:"auto",width:"min(620px, calc(100% - 32px))",height:"fit-content",maxHeight:"calc(100dvh - 32px)",borderRadius:16}} onCancel={e=>{e.preventDefault();closeGeneration();}}>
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
      <button className="button button-primary" disabled={!liveApiEnabled||generating||!!pendingSelection||!Object.keys(selected).length||mock} onClick={createDrafts}>{generating||pendingSelection?'Generating…':'Generate drafts'}</button>
     </div>
    </dialog>

    {error && <p role="alert">{error}</p>}
    {recoveryKey&&restoredRecipient?.key===recoveryKey&&restoredRecipient.error&&!matchingFormRecipient&&<p role="status">{restoredRecipient.error}</p>}
    <div className="outreach-layout"><section className="panel draft-list-panel">
      <div className="panel-heading"><div><h2>Prospect conversations</h2><p>{listing||listError||!page.valid?null:page.total+" conversations"} {requestedProspect&&<Link href="/outreach">Show all</Link>}</p></div></div>
      <label className="bc-conversation-search">Search this page<input className="input" type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Company or subject"/></label>
      {page.outreach.filter(o=>[o.company,o.subject].some(v=>String(v??"").toLowerCase().includes(search.trim().toLowerCase()))).map(o => <button key={o.id} aria-current={o.id===id?"true":undefined} className={"draft-list-item " + (o.id === id ? "draft-selected" : "")} onClick={() => setParams({id:o.id})}>
        <div className="draft-list-copy"><strong>{o.company}</strong><span>{o.subject}</span><span>{o.replyIntent ? "Reply received · "+o.replyIntent : displayStatus(o)}</span></div><Pill>{displayStatus(o)}</Pill></button>)}
      {!listing&&!listError&&search.trim()&&page.outreach.length>0&&!page.outreach.some(o=>[o.company,o.subject].some(v=>String(v??"").toLowerCase().includes(search.trim().toLowerCase())))&&<p role="status">No matches on this page.</p>}
      {listing?<WorkspaceSkeleton view="outreach" part="list"/>:listError?<p role="alert">{listError} <button onClick={list.retry}>Retry</button></p>:page.valid&&page.total===0&&<StateMessage title="No prospect conversations yet" detail="Saved conversations will appear here."/>}
      {offset > 0 && <button className="button button-secondary" onClick={() => paginate(offset-limit)}>Previous</button>}
      {offset+limit < page.total && <button className="button button-secondary" onClick={() => paginate(offset+limit)}>Next</button>}

    </section>
    {detail.enabled&&id&&record?.id!==id&&(detailError?<p role="alert">{detailError} <button onClick={detail.retry}>Retry conversation</button></p>:<WorkspaceSkeleton view="outreach" part="detail"/>)}
    {id && record?.id === id && <Conversation testRecipient={testRecipient} deliveryBlocked={deliveryBlocked} key={record.id + record.status + version + (record.outreach_draft_revisions?.filter(r=>r.stage===0).map(r=>r.id).sort().join('')??'')} record={record} mailbox={mailbox} refresh={refresh}
      onSubmission={({synced, message}) => setNotice({id, text: synced ? "" : message.submission === "SUBMITTED"
        ? "Gmail accepted the email."
        : message.submission === "SEND_FAILED"
          ? "Gmail rejected the email. Check mailbox permissions and recipient address before trying again."
          : message.submission === "DELIVERY_UNKNOWN"
            ? "Submission status is uncertain. Check your Gmail Sent folder before trying again."
            : "Submission status: " + message.submission})}/>}
    </div>{notice?.id === id && notice?.text && <p role="status">{notice.text}</p>}</div>;
}
