import { Mail, Paperclip, CalendarDays, Inbox, FileText, Upload, Send } from "lucide-react";
import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { api, post } from "../api";
import CampaignApproval from "../components/CampaignApproval";
import { usePrototype } from "../context/PrototypeContext";
import MailActivity from "../components/MailActivity";
import { PageHeader, Pill } from "../components/UI";
import { disconnectGmail, startGmailConnection } from "../lib/gmailConnection";

const limit = 25;
const mock = import.meta.env.VITE_USE_MOCK === "true";

function displayStatus(outreach) {
  const sequence = outreach.followup_sequences;
  if (outreach.status === "sent" && sequence?.status === "completed_no_reply") return "Completed without reply";
  return outreach.status;
}


function Conversation({ record, mailbox, refresh, onSubmission }) {
  const {startup,account,bookingUrl}=usePrototype();
  const [attachments,setAttachments]=useState(()=>record.attachments ?? []);
  const bookingBody=`Hi ${record.prospects?.person || 'there'},\n\nThank you for your interest. I'd be happy to walk you through ${startup.product || 'our solution'}. Please choose a convenient time for a discovery call: ${bookingUrl || '(configure your booking link in Settings)'}\n\nBest regards,\n${account.name}`;
  const docs = startup.documents || [];
  const [fileError,setFileError]=useState("");
  async function addFiles(event){const files=Array.from(event.target.files);event.target.value="";try{const added=[];for(const f of files){if(f.size>512*1024)throw Error("Additional files must be under 512 KB each.");const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f);});added.push({id:crypto.randomUUID(),name:f.name,size:f.size,type:f.type,dataUrl,category:"Additional attachment"});}setAttachments(a=>[...a,...added]);setFileError("");}catch(e){setFileError(e.message||"Unable to read file");}}
  const reply = record.outreach_replies?.[0];
  const intent = record.replyIntent || (reply?.intent && reply.intent[0].toUpperCase() + reply.intent.slice(1));
  const response = intent === 'Positive' ? bookingBody : intent === 'Neutral' ? `Hi ${record.prospects?.person},\n\nThanks for your reply. I would be happy to share more information about our solution. Please let me know what would be most useful.\n\nBest regards,\n${account.name}` : `Hi ${record.prospects?.person},\n\nThank you for letting me know. I respect your decision and will not send further outreach.\n\nBest regards,\n${account.name}`;
  const [subject, setSubject] = useState(record.subject);
  const [body, setBody] = useState(record.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sendingRef = useRef(false);
  const editable = ["draft", "drafted", "needs review"].includes(record.status.toLowerCase());
  const attachmentEditable = mock;
  const dirty = subject !== record.subject || body !== record.body || JSON.stringify(attachments)!==JSON.stringify(record.attachments??[]);
  const contacts = record.prospects?.decision_makers || [];
  const contact = record.decision_maker_id ? contacts.find(c => c.id === record.decision_maker_id) : contacts.find(c => c.is_primary) || contacts[0];
  const recipientEmail = contact?.email?.trim() || "";
  const hasValidRecipient = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail);
  const isApproved = /^approved\b/i.test(record.status || "");
  const hasActiveSubmission = record.mail_messages?.some(m => ["SUBMITTED", "SENDING"].includes(m.submission));
  const hasUncertainSubmission = record.mail_messages?.some(m => m.submission === "DELIVERY_UNKNOWN");
  const hasPersistedContent = Boolean(record.subject?.trim() && record.body?.trim());
  const sendBlockReason = !isApproved
    ? "Approve this draft before sending."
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
  async function handleSend() {
    if (busy || sendingRef.current || !canSend) return;
    if (!window.confirm(`Send this approved email to ${recipientEmail}?`)) return;
    sendingRef.current = true;
    try {
      await run(() => post("/outreach/messages/" + record.id + "/sync", {
        action: "send",
        confirm: true,
        to: recipientEmail,
        subject: record.subject,
        body: record.body,
      }));
    } finally {
      sendingRef.current = false;
    }
  }
  async function run(action) {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      if (result?.message) onSubmission(result);
      await refresh();
    }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <section id="prospect-conversation" data-outreach-id={record.id} className="panel email-editor">
    <div className="panel-heading"><div><div className="eyebrow">PROSPECT CONVERSATION</div><h2>{record.prospects?.company}</h2><p>{record.prospects?.person} · {contact?.email || "No recipient email"}</p></div><Pill tone={intent==='Positive'?'green':intent==='Negative'?'low':intent==='Neutral'?'high':'neutral'}>{intent ? 'Reply: '+intent : displayStatus(record)}</Pill></div>
    <section className="bc-conversation-section"><div className="eyebrow">INITIAL OUTREACH</div><h3><Mail size={19}/> Initial email</h3>
    <label>Subject<input className="input" maxLength={200} value={subject} readOnly={!editable} disabled={busy} onChange={e => setSubject(e.target.value)} /></label>
    <label>Message<textarea className="input email-body" rows={8} maxLength={10000} value={body} readOnly={!editable} disabled={busy} onChange={e => setBody(e.target.value)} /></label>
    <section className="bc-attachments"><h3><Paperclip size={18}/> Attachments for this prospect</h3><p>{mock ? "Select documents from your company profile or upload additional supporting files." : "Email attachments are unavailable for live delivery."}</p>
    {attachmentEditable&&<label className="button button-secondary" style={{display:'inline-flex',cursor:'pointer'}}><Upload size={17}/> Add file<input hidden type="file" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.txt" onChange={addFiles}/></label>}
    {!editable&&<p className="field-help">Attachment preview for a future email; previously sent or approved emails are unchanged.</p>}<h4>Company profile & portfolio documents</h4>{!docs.length&&<p>No documents uploaded in onboarding yet.</p>}{docs.map((doc,i)=><label className="bc-file" key={doc.id||i}><input type="checkbox" disabled={!attachmentEditable} checked={attachments.some(a=>a.id===doc.id)} onChange={e=>setAttachments(a=>e.target.checked?[...a,{id:doc.id,name:doc.name,size:doc.size,type:doc.type,category:doc.category}]:a.filter(x=>x.id!==doc.id))}/><FileText className="bc-file-icon" size={22} aria-hidden="true"/><span className="bc-file-description"><strong>{doc.name}</strong><br/>{doc.category||'Company document'} · {Math.ceil((doc.size||0)/1024)} KB</span></label>)}
    {startup.portfolioUrl&&<p>{startup.portfolioLinkName||"Portfolio"}: <a href={startup.portfolioUrl} target="_blank" rel="noreferrer">{startup.portfolioUrl}</a></p>}
    <strong>Selected for this email ({attachments.length})</strong>{attachments.map((doc,i)=><div className="bc-file" key={doc.id||i}><FileText size={18} className="bc-file-icon"/><span className="bc-file-description">{doc.name}</span>{attachmentEditable&&<button type="button" className="button button-secondary" onClick={()=>setAttachments(a=>a.filter((_,j)=>i!==j))}>Remove</button>}</div>)}{!attachments.length&&<p>No attachments selected.</p>}{fileError&&<p role="alert">{fileError}</p>}</section>
    <div className="email-editor-actions">
      {editable && <>
        {(mock || import.meta.env.DEV) && <button className="button button-secondary" disabled={busy || (!mock && (dirty || Boolean(record.draft_generated_at)))} onClick={() => run(() => post("/outreach/ai/generate/" + record.id, {}))}>{mock ? "Generate sample email" : "Generate draft"}</button>}
        <button className="button button-secondary" disabled={busy || !dirty || !subject.trim() || !body.trim()} onClick={() => run(() => api(url, {method:"PATCH", body:JSON.stringify(mock ? {subject, body, attachments} : {subject, body})}))}>Save draft</button>
        <button className="button button-primary" disabled={busy || (!mock && dirty) || !subject.trim() || !body.trim()} title={!mock && dirty ? "Save the draft before approving" : undefined} onClick={() => {if(!window.confirm("Approve this email for campaign review?"))return;run(() => record.isSample ? post(url+'/approve',{subject,body,attachments,version:record.version}) : api(url,{method:'PATCH',body:JSON.stringify(mock ? {subject,body,attachments,status:'approved'} : {status:'approved'})}));}}>{record.isSample?'Approve sample':(mock ? 'Approve for campaign' : 'Approve draft')}</button>
        {import.meta.env.VITE_USE_MOCK === "true" && <button className="button button-secondary" disabled={busy} onClick={()=>{if(window.confirm("Reject this draft? It will not be sent."))run(()=>api(url,{method:"PATCH",body:JSON.stringify({status:"rejected"})}));}}>Reject email</button>}
      </>}
      {import.meta.env.VITE_USE_MOCK === "true" && ["approved","queued","rejected"].includes(record.status) && <button className="button button-secondary" disabled={busy} onClick={()=>run(()=>api(url,{method:"PATCH",body:JSON.stringify({status:"draft"})}))}>{record.status==="rejected"?"Reopen draft":"Revoke approval"}</button>}
      {!mock && isApproved && <>
        <button type="button" className="button button-primary" disabled={busy || !canSend} title={sendBlockReason || undefined} onClick={handleSend}>
          <Send size={16} /> {busy ? "Sending…" : "Send Email"}
        </button>
        {sendBlockReason && <p className="field-help" role="status">{sendBlockReason}</p>}
      </>}
      {mock && ['approved','queued'].includes(record.status)&&<p role="status">{record.status==='queued'?'Queued for simulated campaign delivery.':'Approved — awaiting required campaign approvals.'} No live email is sent.</p>}
    </div>
    </section>
    {record.outreach_replies?.length > 0 && <><section className="bc-conversation-section"><div className="eyebrow">INCOMING EMAIL</div><h3><Inbox size={19}/> Prospect’s reply</h3><p><strong>From:</strong> {record.prospects?.person} · {contact?.email}</p><p><strong>Subject:</strong> Re: {record.subject}</p><div className="bc-reply">{record.outreach_replies[0].body}</div><p><strong>Reply analysis:</strong> {intent} intent.</p></section><section className="bc-conversation-section"><div className="eyebrow">REPLY RESPONSE DRAFT</div><h3><CalendarDays size={19}/> {intent==='Positive'?'Meeting-booking email':intent==='Neutral'?'Personalized reply':'Closing response'}</h3><p><strong>To:</strong> {contact?.email}</p><p><strong>Subject:</strong> {intent==='Positive'?"Let's schedule a conversation":'Re: '+record.subject}</p><label>Email preview<textarea className="input" rows={8} readOnly value={response}/></label>{intent==='Positive' && <><div className="bc-booking"><strong>{bookingUrl?'Calendly booking link included':'Booking link not configured'}</strong><p>{bookingUrl||'Add your booking URL in Settings.'}</p></div>{mock && !record.bookingLinkSent&&<button className="button button-primary" disabled={busy||!bookingUrl} onClick={()=>run(()=>post(url+'/demo-booking',{}))}>{record.bookingLinkSent?'Booking link shared (preview)':'Share booking link (preview)'}</button>}{record.bookingLinkSent&&<Pill tone="green">Booking link shared (preview)</Pill>}</>}{mock && intent==='Negative'&&<p>Sequence stopped. No further outreach.</p>}{!record.bookingLinkSent&&<button className="button button-secondary" onClick={()=>navigator.clipboard.writeText(response).catch(e=>setError(e.message))}>Copy response</button>}</section></>}
    <MailActivity record={record} connected={mailbox?.connected} busy={busy} dirty={dirty} refresh={refresh} run={run}/>
    {error && <p role="alert">{error}</p>}
  </section>;
}

export default function Outreach() {
  const { selectedPlan, refreshProspects } = usePrototype();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const [campaignReady, setCampaignReady] = useState(false);
  const lastScroll = useRef(null);
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState({outreach:[], total:0});
  const [version, setVersion] = useState(0);
  const [record, setRecord] = useState(null);
  const [mailbox, setMailbox] = useState(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState("");
  const requestedProspect = params.get("prospectId") || params.get("prospect");
  const id = params.get("id") || (!requestedProspect ? page.outreach[0]?.id : null);
  useEffect(()=>{if(!requestedProspect)return;let active=true;api('/outreach?limit=1&prospect_id='+encodeURIComponent(requestedProspect)).then(async r=>active && (r.outreach[0]||(await post('/outreach',{prospect_id:requestedProspect})).outreach)).then(r=>{if(active)setParams({id:r.id,review:"1"},{replace:true});}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[requestedProspect,setParams]);
  useEffect(() => { api("/integrations/status").then(({email}) => setMailbox(email)).catch(e => setError(e.message)); }, []);
  useEffect(() => {
    let active = true;
    api("/outreach?limit=" + limit + "&offset=" + offset).then(value => { if (active) setPage(value); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [offset, version]);
  useEffect(() => {
    let active = true;
    if (id) api("/outreach/" + encodeURIComponent(id)).then(value => { if (active) setRecord(value.outreach); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [id, version]);
  // Wait for the campaign section AND the requested conversation to commit.
  // Scrolling before sample drafts load lands in the expanding campaign panel.
  useLayoutEffect(()=>{
    if(!params.get("id") || record?.id!==id || !campaignReady) return;
    const scrollKey = location.key + ':' + id;
    if(lastScroll.current===scrollKey) return;
    const frame=requestAnimationFrame(()=>{
      const target=document.getElementById("prospect-conversation");
      if(!target || target.dataset.outreachId!==String(id)) return;
      target.scrollIntoView({block:"start",behavior:"instant"});
      lastScroll.current=scrollKey;
    });
    return ()=>cancelAnimationFrame(frame);
  },[id,record?.id,params,location.key,campaignReady]);
  function paginate(next) { setRecord(null); setPage({outreach:[],total:page.total}); setParams({}); setOffset(next); }
  async function disconnect() {
    if (!window.confirm("Disconnect Gmail from this workspace?")) return;
    setDisconnecting(true);
    setError("");
    try {
      await disconnectGmail();
      setMailbox(current => ({ ...current, connected: false, email: null }));
    } catch (e) { setError(e.message); }
    finally { setDisconnecting(false); }
  }
  return <div><PageHeader eyebrow="SALES ENGAGEMENT" title="Outreach" description="Review drafts, send approved emails, and track conversations."
    action={<div className="email-editor-actions">
    {mailbox?.connected && <button type="button" className="button button-secondary" disabled={disconnecting} onClick={disconnect}>
      {disconnecting ? "Disconnecting…" : "Disconnect Gmail"}
    </button>}</div>}/>
    <CampaignApproval key={version} onLayoutReady={setCampaignReady} plan={selectedPlan} onChange={()=>setVersion(v=>v+1)} />
    
    {error && <p role="alert">{error}</p>}
    <div className="outreach-layout"><section className="panel draft-list-panel">
      <div className="panel-heading"><div><h2>Prospect conversations</h2><p>{page.total} conversations</p></div></div>
      {page.outreach.map(o => <button key={o.id} className={"draft-list-item " + (o.id === id ? "draft-selected" : "")} onClick={() => setParams({id:o.id})}>
        <div className="draft-list-copy"><strong>{o.company}</strong><span>{o.prospects?.person}</span><span>{o.replyIntent ? "Reply received · "+o.replyIntent : displayStatus(o)}</span></div><Pill>{displayStatus(o)}</Pill></button>)}
      {!page.total && <p>No prospect conversations are available yet.</p>}
      {offset > 0 && <button className="button button-secondary" onClick={() => paginate(offset-limit)}>Previous</button>}
      {offset+limit < page.total && <button className="button button-secondary" onClick={() => paginate(offset+limit)}>Next</button>}
      {mailbox?.configured && !mailbox.connected && <button className="button button-primary" onClick={() => startGmailConnection().catch(e=>setError(e.message))}>Connect Gmail</button>}
    </section>
    {id && record?.id === id && <Conversation key={record.id + record.updated_at} record={record} mailbox={mailbox} refresh={() => setVersion(v => v+1)}
      onSubmission={({synced, message}) => setNotice({id, text: synced ? "" : message.submission === "SUBMITTED"
        ? "Gmail accepted the email."
        : message.submission === "SEND_FAILED"
          ? "Gmail rejected the email. Check mailbox permissions and recipient address before trying again."
          : message.submission === "DELIVERY_UNKNOWN"
            ? "Submission status is uncertain. Check your Gmail Sent folder before trying again."
            : "Submission status: " + message.submission})}/>}
    </div>{notice?.id === id && notice?.text && <p role="status">{notice.text}</p>}</div>;
}
