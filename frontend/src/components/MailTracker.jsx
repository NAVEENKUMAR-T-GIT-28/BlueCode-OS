import { useEffect, useState } from 'react';
import { api, post } from '../api';

export default function MailTracker({ connected, trackingEnabled, trackingLocal, refreshKey }) {
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    api('/outreach/messages?page=' + page).then(result => { if (active) setRows(result.messages); })
      .catch(error => { if (active) setNotice(error.message); });
    return () => { active = false; };
  }, [page, version, refreshKey]);
  async function run(action) {
    setBusy(true);
    setNotice('');
    try {
      const result = await action();
      if (result?.submission) setNotice('Gmail submission status: ' + result.submission);
      setVersion(v => v + 1);
    } catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }
  async function submit(event, message, reply) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    if (!window.confirm('Send this email to ' + (message?.recipient || data.to) + '?')) return;
    form.dataset.requestId ||= crypto.randomUUID();
    await run(async () => {
      const result = await post('/outreach/messages',
        { ...data, parentMessageId: message?.id, eventKey: reply?.event_key, requestId: form.dataset.requestId, confirm: true });
      if (result.submission === 'SUBMITTED') { form.reset(); delete form.dataset.requestId; setPage(1); }
      return result;
    });
  }
  return <section className="panel"><h3>Email tracker</h3>
    {trackingLocal && <p>Local test mode. Open links on the computer running BlueCode. Gmail image opens and external recipients require a public HTTPS tracking address.</p>}
    {trackingEnabled === false && <p role="status">Open and click tracking is off. Set PUBLIC_TRACKING_URL to the public HTTPS address of this backend before sending a new email.</p>}
    {connected && <details><summary>Compose email</summary><form onSubmit={e => submit(e)}>
      <label>Recipient<input className="input" name="to" type="email" required /></label>
      <label>Subject<input className="input" name="subject" maxLength={200} required /></label>
      <label>Message<textarea className="input" name="body" required maxLength={10000} /></label>
      <button disabled={busy}>Review and send</button></form></details>}
    <p>Submitted means Gmail accepted the message. Image proxies and link scanners can register opens and clicks.</p>
    <button type="button" disabled={busy} onClick={() => setVersion(v => v + 1)}>Refresh tracker</button>
    {rows.length === 0 && <p>No tracked messages on this page.</p>}
    {rows.map(m => <article className="panel" key={m.id}>
      <strong>{m.subject}</strong><p>{m.recipient} · {m.submission} · {new Date(m.created_at).toLocaleString()}</p>
      {m.mail_observations.slice().sort((a,b) => a.observed_at.localeCompare(b.observed_at)).map(o => <div key={o.event_key}>
        <strong>{o.kind}</strong> · {new Date(o.observed_at).toLocaleString()}
        {o.excerpt && <p>{o.excerpt}</p>}
        {connected && o.kind === 'REPLIED' && !m.outreach_id && <form onSubmit={e => submit(e,m,o)}>
          <label>Reply<textarea className="input" name="body" required maxLength={10000} /></label>
          <button disabled={busy}>Send reply</button></form>}
      </div>)}
      {connected && m.thread_id && <button disabled={busy} onClick={() => run(() => post('/outreach/messages/' + m.id + '/sync',{}))}>Check Gmail thread</button>}
    </article>)}
    {page > 1 && <button onClick={() => setPage(p => p-1)}>Previous</button>}
    {rows.length === 25 && <button onClick={() => setPage(p => p+1)}>Next</button>}
    <p role="status">{notice}</p></section>;
}
