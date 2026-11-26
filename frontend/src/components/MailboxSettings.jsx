import { useEffect, useState } from 'react';
import { api, post } from '../api';

export default function MailboxSettings() {
  const [connections,setConnections]=useState([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [form,setForm]=useState({provider:'google',to:'',subject:'',body:''});
  const refresh=()=>api('/mail/status').then(x=>setConnections(x.connections)).catch(e=>setError(e.message));
  useEffect(()=>{refresh()},[]);
  async function connect(provider){try{setError('');setBusy(true);const result=await api(`/mail/oauth/${provider}/start`);setError(result.message || 'Mailbox connection is in mock mode.');}catch(e){setError(e.message);}finally{setBusy(false)}}
  async function disconnect(provider){if(!window.confirm(`Disconnect ${provider} mailbox?`))return;try{setBusy(true);await api(`/mail/${provider}`,{method:'DELETE'});await refresh()}catch(e){setError(e.message)}finally{setBusy(false)}}
  async function send(e){e.preventDefault();if(!window.confirm(`Record a mock email activity for ${form.to}? No email will be sent.`))return;try{setBusy(true);setError('');const result=await post('/mail/send',{...form,confirm:true});window.alert(result.message);setForm(v=>({...v,to:'',subject:'',body:''}));}catch(e){setError(e.message)}finally{setBusy(false)}}
  return <section className="card" style={{padding:24,marginTop:24}}>
    <h2>Connected email accounts</h2><p>Mailbox actions are in mock mode. No external account is connected and no email is sent.</p>
    {connections.map(c=><p key={c.provider}><strong>{c.provider==='google'?'Gmail':'Outlook'}:</strong> {c.connected ? c.email : 'Not connected'} <button type="button" disabled={busy || !c.connected} onClick={()=>disconnect(c.provider)}>Disconnect</button></p>)}
    <div style={{display:'flex',gap:12,flexWrap:'wrap',margin:'16px 0'}}><button type="button" className="button button-primary" disabled={busy} onClick={()=>connect('google')}>Connect Gmail</button><button type="button" className="button button-secondary" disabled={busy} onClick={()=>connect('microsoft')}>Connect Outlook</button></div>
    <h3>Record mock email activity</h3><p>The form stores a mock event for this workspace. It does not send a message.</p>
    <form onSubmit={send} style={{display:'grid',gap:10,maxWidth:650}}>
      <select value={form.provider} onChange={e=>setForm({...form,provider:e.target.value})}><option value="google">Gmail</option><option value="microsoft">Outlook</option></select>
      <input type="email" required placeholder="Recipient email" value={form.to} onChange={e=>setForm({...form,to:e.target.value})}/>
      <input required maxLength={200} placeholder="Subject" value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})}/>
      <textarea required rows={5} placeholder="Personalized email draft" value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/>
      <button type="submit" className="button button-primary" disabled={busy}>Review and send</button>
    </form>{error&&<p role="alert" style={{color:'crimson'}}>{error}</p>}
  </section>
}
