import {api} from "../api";
import {PhoneField,CompanyFields} from "../components/ProfileFields";
import {validPhone} from "../lib/profileFields";
import { ArrowLeft, ArrowRight, Building2, Check, FileText, Upload, Mail } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePrototype } from "../context/PrototypeContext";
import { Button } from "../components/UI";

import founderLogo from "../assets/founder-logo.png";

export default function StartupSetup() {
  const navigate = useNavigate();
  const { startup, account, saveForm, saveStartup, updateStartup, updateAccount } = usePrototype();
  const [form, setForm] = useState(() => ({
    ...startup,
    founderName: account?.name || "",
    designation: account?.designation || "",
    mobileNumber: account?.mobileNumber || "",
    contactEmail: account?.contactEmail ?? "",
    website: startup.website || "",
    portfolioUrl: startup.portfolioUrl || "",
    portfolioLinkName: startup.portfolioLinkName || (startup.portfolioUrl ? "Portfolio" : ""),
    problemSolved: startup.problemSolved || "",
  }));
  const demo = import.meta.env.VITE_USE_MOCK === "true";
  const [fileError, setFileError] = useState("");
  const [saving,setSaving] = useState(false);
  const update = (key,value) => setForm(current=>({...current,[key]:value}));

  const submit = async event => {
    event.preventDefault();
    if (!form.founderName?.trim()) return;
    if (form.industry === "Other" && !form.customIndustry?.trim()) {setFileError("Specify your industry.");return;}
    if (!validPhone(form.mobileNumber,form.country)) {setFileError("Enter a valid mobile number.");return;}
    if (saving) return;
    setSaving(true);
    const profile={name:form.founderName.trim(),designation:form.designation,mobileNumber:form.mobileNumber,contactEmail:form.contactEmail};
    const company=Object.fromEntries(['companyName','industry','customIndustry','companySize','country','businessAddress','website','product','problemSolved'].map(key=>[key,form[key]??'']));
    try { if(!demo) await saveForm({company,user:profile,complete:true});
      else await api('/workspace',{method:'PUT',body:JSON.stringify({data:{account:profile,startup:company,setupComplete:true}})}); }
    catch(error){setSaving(false);setFileError(error.message);return;}
    if(demo){updateAccount(profile); saveStartup(company);}
    navigate("/icp-builder");
  };

  return <div className="setup-page">
    <div className="setup-top"><a className="brand" href="/login"><div className="brand-mark">
      <img src={founderLogo} alt="BlueCode-OS logo" />
    </div><div><strong>BlueCode-OS</strong><span>Founder onboarding</span></div></a><span className="step-count">STEP 1 OF 3</span></div>
    <div className="setup-progress"><span style={{ width: "33.33%" }} /></div>
    <div className="setup-container">
      <div className="setup-step-kicker"><span>01</span> YOUR STARTUP</div>
      <h1>First, tell us about your business.</h1>
      <p className="setup-intro">Share the essentials so prospect matching and outreach can use the right company context.</p>
      <div className="step-indicators">
        <div className="step-indicator active"><span>1</span><div><strong>Startup setup</strong><small>Company context</small></div></div>
        <div className="step-indicator"><span>2</span><div><strong>Define your ICP</strong><small>Target customers</small></div></div>
        <div className="step-indicator"><span>3</span><div><strong>Review & approve</strong><small>ICP draft</small></div></div>
      </div>
      <form className="form-card" onSubmit={submit}>
        <div className="form-card-heading"><div className="section-icon"><Building2 size={19} /></div><div><h2>Company information</h2><p>Only the details needed to understand what you offer.</p></div></div>
        <div className="form-grid">
          <div className="form-field full-field">
            <label>Your full name <span>*</span></label>
            <input className="input" required value={form.founderName || ""} onChange={e => update("founderName", e.target.value)} placeholder="Enter your full name" autoComplete="name" />
            <small className="field-help">We’ll use your name for your welcome message and email sign-off.</small>
          </div>
          {[["designation","Designation","text"],["contactEmail","Contact email","email"]].map(([key,label,type])=><div className="form-field" key={key}><label htmlFor={'setup-'+key}>{label}</label><input id={'setup-'+key} className="input" type={type} value={form[key]||""} onChange={e=>update(key,e.target.value)}/></div>)}
          <PhoneField value={form.mobileNumber} country={form.country} onChange={v=>update('mobileNumber',v)}/>

          <div className="form-field">
            <label>Company / startup name <span>*</span></label>
            <input className="input" required value={form.companyName || ""} onChange={e => update("companyName", e.target.value)} placeholder="e.g. Acme Technologies" />
          </div>
          <div className="form-field">
            <label>Company website</label>
            <input className="input" type="url" value={form.website || ""} onChange={e => update("website", e.target.value)} placeholder="https://example.com" />
          </div>
          <CompanyFields data={form} update={update}/>
          <div className="form-field full-field">
            <label>What does your company sell or provide? <span>*</span></label>
            <textarea className="input textarea" required rows={3} value={form.product || ""} onChange={e => update("product", e.target.value)} placeholder="Describe your product or service in a few clear sentences." />
          </div>
          <div className="form-field full-field">
            <label>What problem does your product / service solve? <span>*</span></label>
            <textarea className="input textarea" required rows={2} value={form.problemSolved || ""} onChange={e => update("problemSolved", e.target.value)} placeholder="What challenge does it help customers address?" />
          </div>
        </div>

        <div className="form-card-heading sender-email-heading">
          <div className="section-icon"><Mail size={19} /></div>
          <div><h2>Dedicated outreach email</h2><p>Authenticate your company domain to send outreach through Amazon SES.</p></div>
        </div>
        <div className="ses-setup-panel">
          <div className="ses-intro">
            <strong>Use an email address on your startup’s domain</strong>
            <p>Use an inbox your team owns, such as founder@yourcompany.com, to send approved outreach and receive replies.</p>
          </div>
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="sender-email">Dedicated sender email <span>*</span></label>
              <input id="sender-email" disabled className="input" type="email" value={form.senderEmail || ""} readOnly placeholder="founder@yourcompany.com" autoComplete="email" />
            </div>
            <div className="form-field">
              <label htmlFor="sending-domain">Sending domain <span>*</span></label>
              <input id="sending-domain" disabled className="input" value={form.sendingDomain || ""} readOnly placeholder="yourcompany.com" />
            </div>
          </div>
          <div className="ses-status-grid">
            {["Email ownership","Domain verification","DKIM authentication"].map(label=><div className="ses-status-item" key={label}><span className="ses-status-dot"/><div><strong>{label}</strong><small>Not configured</small></div></div>)}
          </div>
          <div className="ses-guidance">
            <h3>Authenticate your sending domain</h3>
            <ol className="ses-steps">
              <li><strong>Generate records.</strong> Use your company email and matching domain.</li>
              <li><strong>Update DNS.</strong> Add the three CNAME records with your DNS provider or share them with your administrator.</li>
              <li><strong>Check status.</strong> Verification can take up to 72 hours.</li>
            </ol>
            <div className="ses-actions"><button type="button" className="button button-primary" disabled>Generate DNS records</button></div>
            <p className="ses-integration-note">Sender verification is deferred. Continue without configuring a domain.</p>
          </div>
        </div>

        <div className="form-card-heading supporting-doc-heading">
          <div className="section-icon"><FileText size={19} /></div>
          <div><h2>Company profile & portfolio</h2><p>Upload the documents that can support prospect research and personalized outreach.</p></div>
        </div>
        <div className="form-grid document-upload-grid">
          <div className="form-field">
            <label>Document type</label>
            <select className="input" disabled defaultValue="Company Profile">
              <option>Company Profile</option>
              <option>Portfolio</option>
              <option>Case Study</option>
              <option>Other Supporting Document</option>
            </select>
          </div>
          <div className="form-field">
            <label>Upload documents</label>
            <label className="button button-secondary upload-doc-button">
              <Upload size={19} aria-hidden="true" /><span>Choose files</span>
              <input type="file" multiple disabled accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg" />
            </label>
          </div>
        </div>
        <div className="form-grid document-upload-grid"><div className="form-field"><label htmlFor="link-name">Any Applicable Link — name (optional)</label><input disabled id="link-name" className="input" placeholder="e.g. Product demo" value={form.portfolioLinkName} onChange={e=>update('portfolioLinkName',e.target.value)} /></div><div className="form-field"><label htmlFor="portfolio-url">Link URL (optional)</label><input disabled id="portfolio-url" className="input" type="url" placeholder="https://your-company.com/document" value={form.portfolioUrl} onChange={e=>update('portfolioUrl',e.target.value)} /><small>Provide a named link, upload a document, or both.</small></div></div>
        <div className="document-list">
          <p className="document-empty">Document uploads and portfolio links are deferred during onboarding.</p>
        </div>
        {fileError && <p className="file-error" role="alert">{fileError}</p>}
        <div className="form-note"><Check size={16} /> Continue without adding documents or portfolio links.</div>
        <div className="form-actions">
          <button type="button" className="button button-ghost" onClick={() => navigate("/login")}><ArrowLeft size={16} /> Back</button>
          <Button disabled={saving} type="submit" icon={ArrowRight}>Continue to ICP Builder</Button>
        </div>
      </form>
      <p className="privacy-note"></p>
    </div>
  </div>;
}
