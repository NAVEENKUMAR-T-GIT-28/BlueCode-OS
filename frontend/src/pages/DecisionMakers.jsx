import {useFounderList,ListControls} from "../components/FounderList";
import {live} from "../context/FounderContext";
import { ArrowUpRight, Mail, Search, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { usePrototype } from "../context/PrototypeContext";
import { PageHeader, Pill } from "../components/UI";

export default function DecisionMakers() {
  const { prospects = [] } = usePrototype();
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get("q") || "");
  const list=useFounderList("/decision-makers",{q});
  const mockRows = useMemo(() => prospects.filter(p => p.person && `${p.person} ${p.role} ${p.company} ${p.email}`.toLowerCase().includes(q.toLowerCase())), [prospects, q]);
  const contacts=live?list.rows:mockRows;
  return <div>
    <PageHeader eyebrow="CONTACT LIST" title="Decision Makers" description="Find contacts for saved Hunter prospects using the roles in your approved ICP." />
    <div className="contact-toolbar"><div className="search-box"><Search size={17} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search people, roles or companies..." /></div><span className="result-count">{live?list.total:contacts.length} contacts</span></div>
    <ListControls list={list}/><div className="contact-grid">{contacts.map(p => <div className="contact-detail-card" key={p.id}><div className="contact-card-top"><div className="contact-avatar large">{p.person.split(" ").map(x => x[0]).join("")}</div><Pill tone={p.score == null ? "neutral" : p.score >= 90 ? "hot" : p.score >= 70 ? "high" : p.score >= 50 ? "medium" : "low"}>{p.score==null?"Unscored":p.score+" fit"}</Pill></div><h3>{p.person}</h3><p className="contact-role">{p.role}</p><div className="contact-company"><div className="company-avatar">{p.company.slice(0, 1)}</div><div><strong>{p.company}</strong><span>{p.industry}</span></div></div><div className="contact-email"><Mail size={15} /><span>{p.email}</span></div><div className="contact-card-actions"><Link to={`/prospects/${p.prospectId??p.id}`} className="button button-secondary button-full">View intelligence <ArrowUpRight size={15} /></Link></div><div className="source-note">Hunter confidence is not a guarantee of email validity. Confirm relevance before outreach.</div></div>)}</div>
    {contacts.length === 0 && <div className="panel"><div className="empty-state"><Users size={25} /><h3>No contacts found</h3><p>Try searching a different name or company.</p></div></div>}
  </div>;
}
