import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, post } from "../api";
import { PageHeader, Pill } from "../components/UI";
import { disconnectGmail, startGmailConnection } from "../lib/gmailConnection";

const limit = 25;
const date = value => new Date(value).toLocaleString();

function Conversation({ record, mailbox, refresh, onSubmission }) {
  const [subject, setSubject] = useState(record.subject);
  const [body, setBody] = useState(record.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editable = ["draft", "drafted", "needs review"].includes(record.status.toLowerCase());
  const dirty = subject !== record.subject || body !== record.body;
  const contacts = record.prospects?.decision_makers || [];
  const contact = record.decision_maker_id ? contacts.find(c => c.id === record.decision_maker_id) : contacts.find(c => c.is_primary) || contacts[0];
  const url = "/outreach/" + record.id;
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
  const events = [
    { label: "Created", at: record.created_at },
    { label: "Draft generated", at: record.draft_generated_at },
    { label: "Approved", at: record.approved_at },
    { label: "Sent", at: record.sent_at },
    ...record.mail_messages.flatMap(m => [
      { label: m.submission, at: m.created_at },
      ...m.mail_observations.map(o => ({ label: o.kind, at: o.observed_at, detail: o.excerpt }))
    ])
  ].filter(e => e.at).sort((a,b) => Date.parse(a.at) - Date.parse(b.at));
  return <section className="panel email-editor">
    <div className="panel-heading"><div><h2>{record.prospects?.company}</h2><p>{contact?.email || "No recipient email"}</p></div><Pill>{record.status}</Pill></div>
    <label>Subject<input className="input" maxLength={200} value={subject} readOnly={!editable} disabled={busy} onChange={e => setSubject(e.target.value)} /></label>
    <label>Message<textarea className="input email-body" rows={8} maxLength={10000} value={body} readOnly={!editable} disabled={busy} onChange={e => setBody(e.target.value)} /></label>
    {(editable || record.status === "approved") && mailbox && (
      !mailbox.trackingEnabled ? <p>Click tracking is off. Configure the tracking address before sending a link test.</p>
      : mailbox.trackingLocal && <p>Local tracking is enabled. Open the test link on this computer while the backend is running.</p>
    )}
    <div className="email-editor-actions">
      {editable && <>
        <button className="button button-secondary" disabled={busy} onClick={() => run(() => post("/outreach/ai/generate/" + record.id, {}))}>Generate test draft</button>
        <button className="button button-secondary" disabled={busy || !dirty || !subject.trim() || !body.trim()} onClick={() => run(() => api(url, {method:"PATCH", body:JSON.stringify({subject, body})}))}>Save draft</button>
        <button className="button button-primary" disabled={busy || dirty || !subject.trim() || !body.trim()} onClick={() => run(() => api(url, {method:"PATCH", body:JSON.stringify({status:"approved"})}))}>Approve draft</button>
      </>}
      {record.status === "approved" && <button className="button button-primary" disabled={busy || !mailbox?.connected || !contact?.email} onClick={() => {
        if (window.confirm("Send this approved email to " + contact.email + "?")) run(() => post("/outreach/messages/" + record.id + "/sync", {action:"send", subject, body, to:contact.email, confirm:true}));
      }}>Send via Gmail</button>}
    </div>
    <div className="panel-heading"><h3>Activity</h3><button className="button button-secondary" disabled={busy || dirty} onClick={refresh}>Refresh history</button></div>
    {events.map((e,i) => <p key={i}><strong>{e.label}</strong> · {date(e.at)} {e.detail}</p>)}
    {record.outreach_replies.map(r => <p key={r.id}><strong>Reply · {date(r.received_at)}</strong><br/>{r.body}</p>)}
    {record.mail_messages.filter(m => m.thread_id).map(m => <div key={m.id}>
      <p>{m.links?.length ? `${m.links.length} tracked link(s) in this email. Use Refresh history after clicking.`
        : "This email was sent without tracked links. To test clicks, send a new draft with a web link."}</p>
      <button className="button button-secondary" disabled={busy || !mailbox?.connected} onClick={() => run(() => post("/outreach/messages/" + m.id + "/sync", {}))}>Sync {m.subject}</button>
      {m.mail_observations.filter(o => o.kind === "REPLIED").map(o => <form key={o.event_key} onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget;
        const replyBody = form.elements.reply.value.trim();
        if (!replyBody || !window.confirm("Send reply to " + m.recipient + "?")) return;
        form.dataset.requestId ||= crypto.randomUUID();
        run(async () => {
          const result = await post("/outreach/messages/" + m.id + "/sync", {action:"reply", eventKey:o.event_key, body:replyBody, requestId:form.dataset.requestId, confirm:true});
          if (result.message.submission === "SUBMITTED") { form.reset(); delete form.dataset.requestId; }
          return result;
        });
      }}><label>Reply to {m.recipient}<textarea className="input" name="reply" required maxLength={10000}/></label>
        <button className="button button-secondary" disabled={busy || !mailbox?.connected}>Send reply</button></form>)}
    </div>)}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export default function Outreach() {
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState({outreach:[], total:0});
  const [version, setVersion] = useState(0);
  const [record, setRecord] = useState(null);
  const [mailbox, setMailbox] = useState(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState("");
  const id = params.get("id") || page.outreach[0]?.id;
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
    action={mailbox?.connected && <button type="button" className="button button-secondary" disabled={disconnecting} onClick={disconnect}>
      {disconnecting ? "Disconnecting…" : "Disconnect Gmail"}
    </button>}/>
    {error && <p role="alert">{error}</p>}
    <div className="outreach-layout"><section className="panel draft-list-panel">
      <div className="panel-heading"><div><h2>Prospect conversations</h2><p>{page.total} conversations</p></div></div>
      {page.outreach.map(o => <button key={o.id} className={"draft-list-item " + (o.id === id ? "draft-selected" : "")} onClick={() => setParams({id:o.id})}>
        <div className="draft-list-copy"><strong>{o.company}</strong><span>{o.subject || "Untitled draft"}</span></div><Pill>{o.status}</Pill></button>)}
      {!page.total && <p>Create a draft from a prospect to start a conversation.</p>}
      {offset > 0 && <button className="button button-secondary" onClick={() => paginate(offset-limit)}>Previous</button>}
      {offset+limit < page.total && <button className="button button-secondary" onClick={() => paginate(offset+limit)}>Next</button>}
      {mailbox?.configured && !mailbox.connected && <button className="button button-primary" onClick={() => startGmailConnection().catch(e=>setError(e.message))}>Connect Gmail</button>}
    </section>
    {id && record?.id === id && <Conversation key={record.id + record.updated_at} record={record} mailbox={mailbox} refresh={() => setVersion(v => v+1)}
      onSubmission={({synced, message}) => setNotice({id, text: synced ? "" : message.submission === "SUBMITTED"
        ? "Gmail accepted the email. Select Sync to retry the thread check."
        : "Submission status: " + message.submission})}/>}
    </div>{notice?.id === id && notice?.text && <p role="status">{notice.text}</p>}</div>;
}
