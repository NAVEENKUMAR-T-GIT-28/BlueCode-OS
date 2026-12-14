import { disconnectGmail, startGmailConnection } from '../lib/gmailConnection';
import { useEffect, useState } from 'react';
import { api } from '../api';



export default function MailboxSettings({delivery}) {
  const [status, setStatus] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const refresh = () => { setNotice('');setLoading(true); return api('/mail/auth/status').then(setStatus).finally(() => setLoading(false)); };
  useEffect(() => {
    refresh().catch(e => setNotice(e.message));
  }, []);
  async function connect() {
    setBusy(true);
    setNotice('');
    try {
      await startGmailConnection();
    } catch (e) { setNotice(e.message); setBusy(false); }
  }
  async function disconnect() {
    if (!window.confirm('Disconnect Gmail and revoke Google access for this project? Reconnecting will require verification by support.')) return;
    setBusy(true);
    try { await disconnectGmail(); setStatus(null); await refresh(); }
    catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }
  return <section className="panel settings-panel"><h2>Email integration</h2>
    {delivery && <p>{delivery==='blocked'?'Local Gmail connection and reply checks only. Sending is blocked.':'Delivery is restricted to the approved test recipient.'}</p>}
    {loading && <p role="status">Loading mailbox connection…</p>}
    {!loading && !status && <p role="alert">{notice || 'Mailbox status is unavailable.'} <button className="button button-secondary" onClick={() => refresh().catch(e => setNotice(e.message))}>Retry</button></p>}
    {status?.mode === 'AMAZON_SES' && <p>Amazon SES is coming soon.</p>}
    {status?.mode === 'GMAIL_API' && <>
      {status.status === 'reauthorization_required' && <p role="alert">Google authorization for {status.email} expired or was revoked. Reconnect this mailbox to resume future integrations.</p>}
      {status.status?.startsWith('revocation_') ? <p role="alert">Disconnected locally. {status.status==='revocation_uncertain'?'Google revocation could not be confirmed.':'Google accepted the revocation request.'} Verify removal in <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">Google Account connections</a> and contact support before reconnecting.</p>
      : status.connected ? <p>Connected to {status.email} <button className="button button-secondary" disabled={busy} onClick={disconnect}>Disconnect Gmail</button></p>
        : <p>{status.configured ? 'Connect Gmail for future approved outreach and reply checks. BlueCode requests send and read-only mailbox access.' : 'Gmail OAuth credentials are needed in the backend environment.'}
          <button className="button button-primary" disabled={busy || !status.configured} onClick={connect}>{status.status === 'reauthorization_required' ? 'Reconnect Gmail' : 'Connect Gmail'}</button></p>}
      <p className="field-help">Connecting Gmail never sends a message. Each email requires your explicit send action.</p>
    </>}
    {notice && status && <p role="alert">{notice}</p>}</section>;
}
