import { ArrowRight, Compass, ShieldCheck, Target, Eye, CheckCircle2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { usePrototype } from "../context/PrototypeContext";
import founderLogo from "../assets/founder-logo.png";
import { post } from "../api";

import { LEGAL_VERSION, LEGAL_DOCUMENTS } from "../legalDocuments";

export default function Login() {
  const { updateAccount, markAccountCreated, startOnboarding } = usePrototype();
  const [mode, setMode] = useState("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [legalDocument, setLegalDocument] = useState(null);
  const [readDocs, setReadDocs] = useState({});
  const [consents, setConsents] = useState({});
  const [openedAt, setOpenedAt] = useState({});
  const allAccepted = LEGAL_DOCUMENTS.every((doc) => consents[doc.id]?.acceptedAt);
  const activeDocument = useMemo(() => LEGAL_DOCUMENTS.find((doc) => doc.id === legalDocument), [legalDocument]);

  const submit = async (event) => {
    event.preventDefault(); setError(""); setNotice("");
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) { setError("Enter your work email address."); return; }
    if (mode === "forgot") { setError("Password reset requires a verified email recovery service. Contact the administrator."); return; }
    if (password.length < 8) { setError("Password must contain at least 8 characters."); return; }
    try {
      if (mode === "create") {
        if (!name.trim()) { setError("Enter your name."); return; }
        if (!allAccepted) { setError("Read and accept all four agreements."); return; }
        const legalConsents = LEGAL_DOCUMENTS.map(doc => ({ documentId: doc.id, documentTitle: doc.title, version: LEGAL_VERSION, openedAt: openedAt[doc.id] || null, readAt: readDocs[doc.id] || null, accepted: true, acceptedAt: consents[doc.id].acceptedAt }));
        const result = await post('/auth/register', { name: name.trim(), email: normalizedEmail, password, legalConsents });
        updateAccount(result.user); startOnboarding();
        window.location.assign('/startup-setup'); return;
      }
      const result = await post('/auth/login', { email: normalizedEmail, password });
      updateAccount(result.user); markAccountCreated();
      window.location.assign('/dashboard');
    } catch (err) { setError(err.message || 'Sign in failed'); }
  };

  const switchMode = (nextMode) => { setMode(nextMode); setError(""); setNotice(""); setLegalDocument(null); };
  const openDocument = (id) => {
    setOpenedAt((current) => ({ ...current, [id]: current[id] || new Date().toISOString() }));
    setLegalDocument(id);
  };
  const toggleConsent = (doc) => {
    setConsents((current) => ({
      ...current,
      [doc.id]: current[doc.id]?.acceptedAt
        ? { acceptedAt: null }
        : { acceptedAt: new Date().toISOString() },
    }));
  };

  return (
    <main className="auth-page">
      <header className="auth-top">
        <a className="brand auth-brand" href="/login">
          <div className="brand-mark"><img src={founderLogo} alt="BlueCode-OS logo" /></div>
          <div><strong>BlueCode-OS</strong><span>Sales intelligence for founders</span></div>
        </a>
      </header>

      <div className={`auth-layout ${mode === "create" ? "auth-layout-create" : "auth-layout-signin"}`}>
        <section className="auth-hero">
          <div className="hero-chip"><span className="pulse-dot" />Founder-guided intelligence</div>
          <h1>Find the right customers.<br /><span>Know what to do next.</span></h1>
          <p className="auth-hero-description">Turn your ideal customer profile into a focused prospect workflow with useful insights, relevant context, and founder-approved outreach.</p>
          <div className="hero-steps">
            <div><div className="hero-step-icon"><Target size={20} /></div><span><strong>Prioritize with purpose</strong><small>Understand prospect fit and potential.</small></span></div>
            <div><div className="hero-step-icon"><Compass size={20} /></div><span><strong>Act with context</strong><small>Get clear, actionable next steps.</small></span></div>
            <div><div className="hero-step-icon"><ShieldCheck size={20} /></div><span><strong>Stay in control</strong><small>Review messages before outreach.</small></span></div>
          </div>
          <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-glow" />
        </section>

        <section className="auth-card-wrap">
          <div className={`auth-card ${mode === "create" ? "auth-card-create" : "auth-card-signin"} ${mode === "forgot" ? "auth-card-forgot" : ""}`}>
            {mode === "signin" && <div className="eyebrow">WELCOME BACK</div>}
            <h2>{mode === "create" ? "Create your account" : mode === "forgot" ? "Reset your password" : "Sign in to AI Sales Copilot"}</h2>
            {mode === "signin" && <p className="auth-description">Sign in to manage your sales workflow.</p>}
            {mode === "forgot" && <p className="auth-description">Password recovery is pending verified email delivery. Contact the administrator.</p>}

            <form onSubmit={submit}>
              {mode === "create" && <><label className="field-label" htmlFor="account-name">Full name</label><input id="account-name" className="input" type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Enter your name" required /></>}
              <label className="field-label" htmlFor="account-email">Work email</label>
              <input id="account-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@company.com" required />
              {mode !== "forgot" && <><label className="field-label" htmlFor="account-password">Password</label><input id="account-password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "create" ? "new-password" : "current-password"} placeholder="Enter your password" minLength={8} required /></>}
              {mode === "forgot" && <><label className="field-label" htmlFor="new-password">New password</label><input id="new-password" className="input" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" placeholder="Enter a new password" minLength={8} required /></>}

              {mode === "create" && <div className="agreement-list">
                <div className="agreement-heading">Required agreements <span>{LEGAL_DOCUMENTS.filter((doc) => consents[doc.id]?.acceptedAt).length} of 4 accepted</span></div>
                {LEGAL_DOCUMENTS.map((doc) => {
                  const hasRead = Boolean(readDocs[doc.id]);
                  const accepted = Boolean(consents[doc.id]?.acceptedAt);
                  return <div className={`agreement-row ${accepted ? "is-accepted" : ""}`} key={doc.id}>
                    <input id={`agreement-${doc.id}`} type="checkbox" checked={accepted} disabled={!hasRead} onChange={() => toggleConsent(doc)} aria-label={`Agree to ${doc.title}`} />
                    <label htmlFor={`agreement-${doc.id}`}>I agree to the <button type="button" className="agreement-document-link" onClick={() => openDocument(doc.id)}>{doc.title}</button></label>
                    <span className={`agreement-status ${hasRead ? "read" : "unread"}`}>{accepted ? <><CheckCircle2 size={15} /> Accepted</> : hasRead ? "Read" : "Read first"}</span>
                  </div>;
                })}
                <p className="agreement-help">Open each document and scroll to the end. Its checkbox will then become available.</p>
              </div>}

              {error && <p className="auth-error" role="alert">{error}</p>}
              {notice && <p className="auth-success" role="status">{notice}</p>}
              <button className="button button-primary button-full" type="submit">{mode === "create" ? "Create account" : mode === "forgot" ? "Update password" : "Sign in"}<ArrowRight size={18} /></button>
            </form>

            {mode === "signin" && <button type="button" className="auth-reset-link" onClick={() => switchMode("forgot")}>Forgot password?</button>}
            {mode === "forgot" && <button type="button" className="auth-reset-link" onClick={() => switchMode("signin")}>Back to sign in</button>}
            {mode !== "forgot" && <p className="auth-switch">{mode === "create" ? "Already have an account?" : "New to BlueCode-OS?"} <button type="button" className="text-button" onClick={() => switchMode(mode === "create" ? "signin" : "create")}>{mode === "create" ? "Sign in" : "Create account"}</button></p>}
            {mode === "signin" && <p className="auth-admin-entry"><ShieldCheck size={15} aria-hidden="true" /><span>Website administrator?</span> <Link to="/admin/login">Sign in to the admin console</Link></p>}
            {mode === "create" && <p className="agreement-storage-note">Agreement acceptance is recorded on the server. These documents are placeholders pending approval.</p>}
            {mode === "forgot" && <p className="agreement-storage-note">Password recovery is disabled until a verified recovery channel is configured.</p>}
          </div>
        </section>
      </div>

      {activeDocument && <div className="legal-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setLegalDocument(null); }}>
        <section className="legal-modal legal-reading-modal" role="dialog" aria-modal="true" aria-labelledby="legal-modal-title">
          <button className="legal-modal-close" type="button" onClick={() => setLegalDocument(null)} aria-label="Close document">×</button>
          <div className="eyebrow">BLUECODE-OS · DEMO DOCUMENT</div>
          <h2 id="legal-modal-title">{activeDocument.title}</h2>
          <p className="legal-placeholder-copy">{activeDocument.intro}</p>
          <div className="legal-demo-warning">DEMO CONTENT — replace with the approved document before public/customer launch.</div>
          <div className="legal-reading-content" onScroll={(event) => {
            const el = event.currentTarget;
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 12) {
              setReadDocs((current) => ({ ...current, [activeDocument.id]: current[activeDocument.id] || new Date().toISOString() }));
            }
          }}>
            {activeDocument.sections.map(([heading, copy]) => <section key={heading}><h3>{heading}</h3><p>{copy}</p></section>)}
            <p className="legal-end-marker">End of demo document</p>
          </div>
          <div className="legal-modal-actions">
            <span>{readDocs[activeDocument.id] ? "Document read — agreement checkbox is now enabled." : "Scroll through the entire document to enable its agreement checkbox."}</span>
            <button className="button button-primary" type="button" disabled={!readDocs[activeDocument.id]} onClick={() => setLegalDocument(null)}>{readDocs[activeDocument.id] ? "Continue" : "Read to the end"}</button>
          </div>
        </section>
      </div>}
    </main>
  );
}
