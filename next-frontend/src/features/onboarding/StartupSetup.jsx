"use client";
import { LoadingState } from "../../shared/components/ui/AsyncStates.jsx";
import {liveApiEnabled} from "../../config/passive.js";
import {sampleStartup} from "./sampleStartup.js";
import {startupPath} from "./startup-api.js";
import {PhoneField,CompanyFields} from "../../shared/components/forms/ProfileFields.jsx";
import {fitOffering,validPhone} from "../../shared/validation/profileFields.js";
import { ArrowLeft, ArrowRight, Building2, Check, FileText, Upload, Mail } from "lucide-react";
import { useState, useRef } from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import { useFounderRead } from "../../shared/hooks/useFounderRead.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { Button } from "../../shared/components/ui/UI.jsx";

const founderLogo = "/bluecode-logo.png";

export default function StartupSetup() {
  const auth=useAuth();
  const active=typeof auth.updateStartup=== "function";
  const query=useFounderRead(active?startupPath:"/startup");
  if(active && query.isPending) return <LoadingState label="Loading startup"/>;
  if(active && (query.error || !query.data?.startup || !query.data?.account)) return <p role="alert">Startup unavailable. <button onClick={()=>query.refetch().catch(()=>{})}>Retry</button></p>;
  return <StartupForm startup={query.data?.startup ?? {}} account={query.data?.account ?? {}}/>;
}
function StartupForm({startup,account}) {
  const router = useRouter();
  const auth=useAuth();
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
  const offering=fitOffering(form);

  const [fileError, setFileError] = useState("");
  const [saving,setSaving] = useState(false);
  const pending=useRef(false);
  const update = (key,value) => setForm(current=>({...current,[key]:value}));

  const submit = async event => {
    event.preventDefault();
    if (!form.founderName?.trim()) return;
    if (form.industry === "Other" && !form.customIndustry?.trim()) {setFileError("Specify your industry.");return;}
    if (!validPhone(form.mobileNumber,form.country)) {setFileError("Enter a valid mobile number.");return;}
    if (offering.error) {setFileError(offering.error);return;}
    if (pending.current) return;
    pending.current=true;
    setSaving(true);
    try {
      if(typeof auth.updateStartup!=="function")throw Error("Startup saving disabled");
      await auth.updateStartup(form);
      if(!auth.isCurrent())throw Error("Session changed");
      await auth.refresh();
      router.replace("/onboarding/icp");
    } catch(error){setFileError(error.message);}
    finally {pending.current=false;setSaving(false);}
  };

  return <div className="setup-page">
    <div className="setup-top"><Link className="brand" href="/login"><div className="brand-mark">
      <img src={founderLogo} alt="BlueCode-OS logo" />
    </div><div><strong>BlueCode-OS</strong><span>Founder onboarding</span></div></Link><span className="step-count">STEP 1 OF 3</span></div>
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
        <div className="form-card-heading"><div className="section-icon"><Building2 size={19} /></div><div>
          <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
            <h2>Company information</h2>
            {liveApiEnabled && typeof auth.updateStartup==="function" &&
              <button type="button" className="button button-secondary" disabled={saving}
                onClick={()=>{setForm(sampleStartup);setFileError("");}}>Fill Sample Data</button>}
          </div>
          <p>Only the details needed to understand what you offer.</p></div></div>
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
            <small aria-live="polite" className="field-help">ICP fit uses both descriptions and one line break · {offering.count}/600. {offering.error}</small>
          </div>
        </div>

        <div className="form-card-heading sender-email-heading">
          <div className="section-icon"><Mail size={19} /></div>
          <div><h2>Outreach email</h2><p>Connect Gmail in Settings after setup. No email is sent during onboarding.</p></div>
        </div>

        <div className="form-card-heading supporting-doc-heading">
          <div className="section-icon"><FileText size={19} /></div>
          <div><h2>Company profile & portfolio</h2><p>Document uploads are unavailable during setup. You can add a portfolio link later in Settings.</p></div>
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
        <div className="form-grid document-upload-grid"><div className="form-field"><label htmlFor="link-name">Any Applicable Link — name (optional)</label><input disabled id="link-name" className="input" placeholder="e.g. Product demo" value={form.portfolioLinkName} onChange={e=>update('portfolioLinkName',e.target.value)} /></div><div className="form-field"><label htmlFor="portfolio-url">Link URL (optional)</label><input disabled id="portfolio-url" className="input" type="url" placeholder="https://your-company.com/document" value={form.portfolioUrl} onChange={e=>update('portfolioUrl',e.target.value)} /><small>Portfolio links are managed in Settings.</small></div></div>
        <div className="document-list">
          <p className="document-empty">Document uploads and portfolio links are deferred during onboarding.</p>
        </div>
        {typeof auth.updateStartup!=="function" && <p role="status">Saving is currently unavailable.</p>}
        {fileError && <p className="file-error" role="alert">{fileError}</p>}
        <div className="form-note"><Check size={16} /> Continue without adding documents or portfolio links.</div>
        <div className="form-actions">
          <button type="button" className="button button-ghost" onClick={() => router.push("/login")}><ArrowLeft size={16} /> Back</button>
          <Button disabled={saving||typeof auth.updateStartup!=="function"} type="submit" icon={ArrowRight}>Continue to ICP Builder</Button>
        </div>
      </form>
      <p className="privacy-note"></p>
    </div>
  </div>;
}
