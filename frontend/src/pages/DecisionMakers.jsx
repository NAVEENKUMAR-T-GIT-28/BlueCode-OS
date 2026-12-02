import { ArrowUpRight, Mail, Search, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { usePrototype } from "../context/PrototypeContext";
import { PageHeader, Pill } from "../components/UI";
import { useHunterAvailability } from "../lib/useHunterAvailability";
import { post } from "../api";

export default function DecisionMakers() {
  const { prospects, refreshProspects } = usePrototype();
  const hunter = useHunterAvailability();
  const [q, setQ] = useState("");
  const [domain, setDomain] = useState(() => new URLSearchParams(window.location.search).get("domain") || "");
  const [liveContacts, setLiveContacts] = useState([]);
  const [notice, setNotice] = useState("");
  const [liveError, setLiveError] = useState("");
  const [busy, setBusy] = useState(false);
  const contacts = useMemo(() => prospects.filter(p => p.person && `${p.person} ${p.role} ${p.company} ${p.email}`.toLowerCase().includes(q.toLowerCase())), [prospects, q]);
  return <div>
    <PageHeader eyebrow="CONTACT LIST" title="Decision Makers" description="Find contacts for saved Hunter prospects using the roles in your approved ICP." />
    <div className="panel" style={{ padding: 18, marginBottom: 18 }}>
      <strong>Find contacts through Hunter</strong>
      <form onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        setLiveContacts([]);
        setNotice("");
        setLiveError("");
        try {
          const result = await post("/contacts/find", {domain:domain.trim().toLowerCase()});
          setLiveContacts(result.contacts);
          setNotice(result.reason || (result.contacts.length ? "Contact saved." : "No matching contact found."));
          if (result.contacts.length) await refreshProspects();
        } catch (err) { setLiveError(err.message); }
        finally { setBusy(false); }
      }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input className="input" placeholder="company.com" aria-label="Company domain" value={domain} onChange={e => setDomain(e.target.value)} required style={{ flex: 1, minWidth: 170 }} />
        <button className="button button-primary" disabled={busy || !hunter.available}>{busy ? 'Searching...' : 'Find contacts'}</button>
      </form>
      {hunter.message && <p>{hunter.message}</p>}
      {liveError && <p role="alert">{liveError}</p>}
      {notice && <p role="status">{notice}</p>}
      {liveContacts.map(c => <div key={c.email} style={{ padding: 8, borderBottom: '1px solid #ddd' }}><strong>{c.name || 'Contact'}</strong> — {c.position || 'Role not provided'} — {c.email} (Hunter confidence: {c.confidence ?? 'N/A'})</div>)}
    </div>
    <div className="contact-toolbar"><div className="search-box"><Search size={17} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search people, roles or companies..." /></div><span className="result-count">{contacts.length} contacts</span></div>
    <div className="contact-grid">{contacts.map(p => <div className="contact-detail-card" key={p.id}><div className="contact-card-top"><div className="contact-avatar large">{p.person.split(" ").map(x => x[0]).join("")}</div><Pill tone={p.score >= 90 ? "hot" : p.score >= 70 ? "high" : p.score >= 50 ? "medium" : "low"}>{p.score} fit</Pill></div><h3>{p.person}</h3><p className="contact-role">{p.role}</p><div className="contact-company"><div className="company-avatar">{p.company.slice(0, 1)}</div><div><strong>{p.company}</strong><span>{p.industry}</span></div></div><div className="contact-email"><Mail size={15} /><span>{p.email}</span></div><div className="contact-card-actions"><Link to={`/prospects/${p.id}`} className="button button-secondary button-full">View intelligence <ArrowUpRight size={15} /></Link></div><div className="source-note">Hunter confidence is not a guarantee of email validity. Confirm relevance before outreach.</div></div>)}</div>
    {contacts.length === 0 && <div className="panel"><div className="empty-state"><Users size={25} /><h3>No contacts found</h3><p>Try searching a different name or company.</p></div></div>}
  </div>;
}
