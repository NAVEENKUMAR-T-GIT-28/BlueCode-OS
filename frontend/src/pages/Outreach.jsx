import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, post } from "../api";
import CampaignApproval from "../components/CampaignApproval";
import { usePrototype } from "../context/PrototypeContext";
import MailActivity from "../components/MailActivity";
import { PageHeader, Pill } from "../components/UI";
import { disconnectGmail, startGmailConnection } from "../lib/gmailConnection";

const limit = 25;

function displayStatus(outreach) {
  const sequence = outreach.followup_sequences;
  if (outreach.status === "sent" && sequence?.status === "completed_no_reply") return "Completed without reply";
  return outreach.status;
}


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
  return <section className="panel email-editor">
    <div className="panel-heading"><div><h2>{record.prospects?.company}</h2><p>{contact?.email || "No recipient email"}</p></div><Pill>{displayStatus(record)}</Pill></div>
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
    <MailActivity record={record} connected={mailbox?.connected} busy={busy} dirty={dirty} refresh={refresh} run={run}/>
    {error && <p role="alert">{error}</p>}
  </section>;
}

function NewOutreach({ onCreate, onCancel }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api("/prospects?sort=company&order=asc&limit=25&page=" + page)
      .then(value => { if (active) setResult(value); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [page]);
  function changePage(next) {
    setResult(null);
    setSelected("");
    setError("");
    setPage(next);
  }
  async function submit(event) {
    event.preventDefault();
    if (!selected || saving) return;
    setSaving(true);
    setError("");
    try {
      const { outreach } = await post("/outreach/", { prospect_id: selected });
      onCreate(outreach.id);
    } catch (e) { setError(e.message); setSaving(false); }
  }
  return <form className="panel" onSubmit={submit} aria-label="Create new outreach">
    <label>Prospect<select className="input" required disabled={saving || !result?.data?.length}
      value={selected} onChange={e => setSelected(e.target.value)}>
      <option value="">{result ? "Select a prospect" : "Loading prospects…"}</option>
      {result?.data?.map(p => <option key={p.id} value={p.id}>{p.company}{p.domain && " · " + p.domain}</option>)}
    </select></label>
    {result?.total === 0 && <p>Add a prospect on the Prospects page to create an outreach draft.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="email-editor-actions">
      {page > 1 && <button type="button" disabled={saving} onClick={() => changePage(page - 1)}>Previous prospects</button>}
      {page * 25 < result?.total && <button type="button" disabled={saving} onClick={() => changePage(page + 1)}>Next prospects</button>}
      <button className="button button-primary" disabled={!selected || saving}>{saving ? "Creating…" : "Create draft"}</button>
      <button type="button" className="button button-secondary" disabled={saving} onClick={onCancel}>Cancel</button>
    </div>
  </form>;
}

export default function Outreach() {
  const { selectedPlan } = usePrototype();
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState({outreach:[], total:0});
  const [version, setVersion] = useState(0);
  const [record, setRecord] = useState(null);
  const [mailbox, setMailbox] = useState(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [creating, setCreating] = useState(false);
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
    action={<div className="email-editor-actions"><button type="button" className="button button-primary" aria-expanded={creating} disabled={creating} onClick={() => setCreating(true)}>Create new outreach</button>
    {mailbox?.connected && <button type="button" className="button button-secondary" disabled={disconnecting} onClick={disconnect}>
      {disconnecting ? "Disconnecting…" : "Disconnect Gmail"}
    </button>}</div>}/>
    <CampaignApproval plan={selectedPlan} />
    <p>Existing Gmail conversation tools below are for the current manual workflow; automated SES campaigns require backend activation and server-side approval enforcement.</p>
    {creating && <NewOutreach onCancel={() => setCreating(false)} onCreate={draftId => {
      setCreating(false);
      setOffset(0);
      setParams({id:draftId});
      setVersion(v => v + 1);
    }}/>}
    {error && <p role="alert">{error}</p>}
    <div className="outreach-layout"><section className="panel draft-list-panel">
      <div className="panel-heading"><div><h2>Prospect conversations</h2><p>{page.total} conversations</p></div></div>
      {page.outreach.map(o => <button key={o.id} className={"draft-list-item " + (o.id === id ? "draft-selected" : "")} onClick={() => setParams({id:o.id})}>
        <div className="draft-list-copy"><strong>{o.company}</strong><span>{o.subject || "Untitled draft"}</span></div><Pill>{displayStatus(o)}</Pill></button>)}
      {!page.total && <p>Create a draft from a prospect to start a conversation.</p>}
      {offset > 0 && <button className="button button-secondary" onClick={() => paginate(offset-limit)}>Previous</button>}
      {offset+limit < page.total && <button className="button button-secondary" onClick={() => paginate(offset+limit)}>Next</button>}
      {mailbox?.configured && !mailbox.connected && <button className="button button-primary" onClick={() => startGmailConnection().catch(e=>setError(e.message))}>Connect Gmail</button>}
    </section>
    {id && record?.id === id && <Conversation key={record.id + record.updated_at} record={record} mailbox={mailbox} refresh={() => setVersion(v => v+1)}
      onSubmission={({synced, message}) => setNotice({id, text: synced ? "" : message.submission === "SUBMITTED"
        ? "Gmail accepted the email."
        : "Submission status: " + message.submission})}/>}
    </div>{notice?.id === id && notice?.text && <p role="status">{notice.text}</p>}</div>;
}
