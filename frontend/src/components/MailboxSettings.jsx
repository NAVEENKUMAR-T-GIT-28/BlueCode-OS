import { startGmailConnection } from '../lib/gmailConnection';
import { useEffect, useState } from 'react';
import { api } from '../api';
import MailTracker from './MailTracker';


export default function MailboxSettings() {
  const [status, setStatus] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => api('/outreach/mailbox').then(setStatus);
  useEffect(() => {
    refresh().catch(e => setNotice(e.message));
  }, []);
  async function connect() {
    setBusy(true);
    try {
      await startGmailConnection();
    } catch (e) { setNotice(e.message); setBusy(false); }
  }
  async function disconnect() {
    if (!window.confirm('Disconnect Gmail from this workspace?')) return;
    setBusy(true);
    try { await api('/outreach/mailbox', { method:'DELETE' }); await refresh(); }
    catch (e) { setNotice(e.message); }
    finally { setBusy(false); }
  }
  return <section className="panel settings-panel"><h2>Email integration</h2>
    {status?.mode === 'AMAZON_SES' && <p>Amazon SES is coming soon.</p>}
    {status?.mode === 'GMAIL_API' && <>
      {status.connected ? <p>Connected to {status.email} <button disabled={busy} onClick={disconnect}>Disconnect Gmail</button></p>
        : <p>{status.configured ? 'Connect Gmail to send approved outreach and check replies. BlueCode requests send and read-only mailbox access. Matched replies and bounce details are saved to this workspace.' : 'Gmail OAuth credentials are needed in the backend environment.'}
          <button disabled={busy || !status.configured} onClick={connect}>Connect Gmail</button></p>}
      {status.configured && <>{!status.trackingEnabled && <p>Set the HTTPS public tracking URL in the backend environment to capture link and image requests.</p>}
        <MailTracker trackingLocal={status.trackingLocal} connected={status.connected} /></>}
    </>}
    <p role="status">{notice}</p></section>;
}
