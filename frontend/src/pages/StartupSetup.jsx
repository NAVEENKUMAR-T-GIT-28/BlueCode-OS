import {api} from "../api";
import {PhoneField,CompanyFields} from "../components/ProfileFields";
import {validPhone} from "../lib/profileFields";
import { ArrowLeft, ArrowRight, Building2, Check, FileText, Upload, X, RefreshCw, Mail, Copy } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePrototype } from "../context/PrototypeContext";
import { Button } from "../components/UI";
import { validateSender, previewRecords } from "../lib/domainPreview";
import founderLogo from "../assets/founder-logo.png";

const OBJECTIVE = "Book Qualified Discovery Conversations";
const MAX_FILE_SIZE = 1024 * 1024;
const MAX_TOTAL_FILE_SIZE = 1500 * 1024;

const formatSize = bytes => bytes < 1024 * 1024
  ? `${Math.max(1, Math.round(bytes / 1024))} KB`
  : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

const readFile = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
  reader.readAsDataURL(file);
});

export default function StartupSetup() {
  const navigate = useNavigate();
  const { startup, account, saveForm, saveStartup, updateStartup, updateAccount } = usePrototype();
  const [form, setForm] = useState(() => ({
    ...startup,
    founderName: account?.name || "",
    designation: account?.designation || "",
    mobileNumber: account?.mobileNumber || "",
    contactEmail: account?.contactEmail || account?.email || "",
    website: startup.website || "",
    portfolioUrl: startup.portfolioUrl || "",
    portfolioLinkName: startup.portfolioLinkName || (startup.portfolioUrl ? "Portfolio" : ""),
    problemSolved: startup.problemSolved || "",
    documents: Array.isArray(startup.documents) ? startup.documents : [],
    objective: OBJECTIVE
  }));
  const demo = import.meta.env.VITE_USE_MOCK === "true";
  const [domainPreview, setDomainPreview] = useState(null);
  const [domainMessage, setDomainMessage] = useState("");
  const [domainError, setDomainError] = useState("");
  const changeSender = (key, value) => {
    setDomainPreview(null); setDomainMessage(""); setDomainError("");
    const patch = { [key]: value, senderEmailVerified: false, sesDomainVerified: false, sesDkimVerified: false };
    setForm(current => ({...current, ...patch})); if (demo) updateStartup(patch);
  };
  const generateRecords = () => {
    setDomainError(""); setDomainMessage("");
    try { const {domain} = validateSender(form.senderEmail, form.sendingDomain); setDomainPreview({records: previewRecords(domain), simulated: false}); }
    catch (error) { setDomainPreview(null); setDomainError(error.message); }
  };
  const copyRecord = async (value) => {
    try { await navigator.clipboard.writeText(value); setDomainMessage("Copied sample value."); }
    catch { setDomainMessage("Clipboard unavailable. Select and copy the value manually."); }
  };
  const [documentCategory, setDocumentCategory] = useState("Company Profile");
  const [fileError, setFileError] = useState("");
  const [replaceId, setReplaceId] = useState(null);
  const replaceInput = useRef(null);

  const update = (key, value) => {
    setForm(current => ({ ...current, [key]: value }));
    if (!demo) return;
    if (key === "founderName") updateAccount({ name: value });
    else if (["designation","mobileNumber","contactEmail"].includes(key)) updateAccount({[key]:value});
    else updateStartup({ [key]: value });
  };

  const addFiles = async event => {
    const files = Array.from(event.target.files || []);
    const replacing = event.target === replaceInput.current;
    const replacingId = replacing ? replaceId : null;
    let documents = [...form.documents];
    setFileError("");

    try {
      for (const file of files) {
        if (file.size > MAX_FILE_SIZE) {
          setFileError(`${file.name} exceeds the 1 MB per-file limit in this browser prototype.`);
          continue;
        }
        const oldFile = replacingId ? documents.find(item => item.id === replacingId) : null;
        const usedBytes = documents.reduce((total, item) => total + (item.size || 0), 0) - (oldFile?.size || 0);
        if (usedBytes + file.size > MAX_TOTAL_FILE_SIZE) {
          setFileError("Company documents are limited to 1.5 MB total in this browser prototype.");
          continue;
        }
        const dataUrl = await readFile(file);
        const item = {
          id: replacingId || `company-doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          type: file.type || "Unknown file type",
          size: file.size,
          category: oldFile?.category || documentCategory,
          dataUrl,
          uploadedAt: new Date().toISOString()
        };
        documents = replacingId
          ? documents.map(doc => doc.id === replacingId ? item : doc)
          : [...documents, item];
      }
      update("documents", documents);
    } catch (error) {
      setFileError(error.message || "Unable to read the selected file.");
    } finally {
      event.target.value = "";
      setReplaceId(null);
    }
  };

  const removeDocument = id => update("documents", form.documents.filter(item => item.id !== id));

  const submit = async event => {
    event.preventDefault();
    if (!form.founderName?.trim()) return;
    if (form.industry === "Other" && !form.customIndustry?.trim()) {setFileError("Specify your industry.");return;}
    if (!validPhone(form.mobileNumber,form.country)) {setFileError("Enter a valid mobile number.");return;}
    let sender;
    try { sender = validateSender(form.senderEmail, form.sendingDomain); }
    catch (error) { setDomainError(error.message); document.getElementById("sender-domain-error")?.scrollIntoView({block:"center"}); return; }
    if ((form.portfolioUrl.trim() || form.portfolioLinkName.trim()) && (!form.portfolioLinkName.trim() || !/^https?:\/\/[^\s]+$/i.test(form.portfolioUrl.trim()))) { setFileError('Enter a link name and a valid HTTP or HTTPS URL.'); return; }
    const profile={...account,name:form.founderName.trim(),designation:form.designation,mobileNumber:form.mobileNumber,contactEmail:form.contactEmail};
    const company={...form,industry:demo && form.industry === "Other" ? form.customIndustry.trim() : form.industry,senderEmail:sender.email,sendingDomain:sender.domain,objective:OBJECTIVE};
    try { if(!demo) await saveForm({company,user:profile,complete:true});
      else await api('/workspace',{method:'PUT',body:JSON.stringify({data:{account:profile,startup:company,setupComplete:true}})}); }
    catch(error){setFileError(error.message);return;}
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
              <input id="sender-email" required className="input" type="email" value={form.senderEmail || ""} onChange={e => changeSender("senderEmail", e.target.value)} placeholder="founder@yourcompany.com" autoComplete="email" />
            </div>
            <div className="form-field">
              <label htmlFor="sending-domain">Sending domain <span>*</span></label>
              <input id="sending-domain" required className="input" value={form.sendingDomain || ""} onChange={e => changeSender("sendingDomain", e.target.value)} placeholder="yourcompany.com" />
            </div>
          </div>
          <div className="ses-status-grid">
            {[["Email ownership", "Not verified"], ["Domain verification", domainPreview?.simulated ? "Verified (simulation)" : domainPreview ? "Waiting for DNS records" : "Not started"], ["DKIM authentication", domainPreview?.simulated ? "Verified (simulation)" : "Not configured"]].map(([label, status], i) => <div className="ses-status-item" key={label}><span className="ses-status-dot" style={i > 0 && domainPreview?.simulated ? {background: "#16a34a"} : undefined}/><div><strong>{label}</strong><small>{status}</small></div></div>)}
          </div>
          <div className="ses-guidance">
            <h3>Authenticate your sending domain</h3>
            <ol className="ses-steps">
              <li><strong>Generate records.</strong> Use your company email and matching domain.</li>
              <li><strong>Update DNS.</strong> Add the three CNAME records with your DNS provider or share them with your administrator.</li>
              <li><strong>Check status.</strong> Verification can take up to 72 hours.</li>
            </ol>
            <div className="ses-actions"><button type="button" className="button button-primary" disabled={!demo} onClick={generateRecords}>{domainPreview ? "Regenerate sample records" : "Generate DNS records"}</button></div>
            <div id="sender-domain-error">{domainError && <p className="file-error" role="alert">{domainError}</p>}</div>
            {domainPreview && <div className="ses-dns-records">
              <div className="ses-dns-heading"><h3>DNS records</h3><span>Preview only — do not publish</span></div>
              {domainPreview.records.map((record,i) => <div className="ses-dns-row" key={record.name}>
                <strong className="ses-dns-type">CNAME {i+1}</strong>
                {[ ["Name / Host",record.name], ["Value / Target",record.value] ].map(([label,value]) => <div className="ses-dns-value" key={label}><small>{label}</small><div><code>{value}</code><button type="button" className="ses-copy" title={`Copy ${label}`} aria-label={`Copy record ${i+1} ${label}`} onClick={()=>copyRecord(value)}><Copy size={16}/></button></div></div>)}
              </div>)}
              <div className="ses-actions"><button type="button" className="button button-secondary" onClick={()=>copyRecord(domainPreview.records.map(r=>`${r.type}\t${r.name}\t${r.value}`).join("\n"))}><Copy size={16}/> Copy all records</button><button type="button" className="button button-secondary" onClick={()=>setDomainMessage(domainPreview.simulated ? "Sample domain verification complete." : "Waiting for DNS records (preview).") }><RefreshCw size={16}/> Check verification status</button></div>
              {!domainPreview.simulated && <button type="button" className="button button-ghost ses-simulate" onClick={()=>{setDomainPreview(current=>({...current,simulated:true}));setDomainMessage("Sample verification complete. No real email sending is enabled.");}}>Simulate verification (demo)</button>}
            </div>}
            <p className="ses-integration-note">{demo ? "Demo: sample DNS records only. No live verification or email sending." : "Live verification requires backend SES integration."} You can continue onboarding while verification is pending.</p>
            {domainMessage && <p className="ses-feedback" role="status">{domainMessage}</p>}
          </div>
        </div>

        <div className="form-card-heading supporting-doc-heading">
          <div className="section-icon"><FileText size={19} /></div>
          <div><h2>Company profile & portfolio</h2><p>Upload the documents that can support prospect research and personalized outreach.</p></div>
        </div>
        <div className="form-grid document-upload-grid">
          <div className="form-field">
            <label>Document type</label>
            <select className="input" value={documentCategory} onChange={e => setDocumentCategory(e.target.value)}>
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
              <input type="file" multiple onChange={addFiles} accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg" />
            </label>
          </div>
        </div>
        <div className="form-grid document-upload-grid"><div className="form-field"><label htmlFor="link-name">Any Applicable Link — name (optional)</label><input id="link-name" className="input" placeholder="e.g. Product demo" value={form.portfolioLinkName} onChange={e=>update('portfolioLinkName',e.target.value)} /></div><div className="form-field"><label htmlFor="portfolio-url">Link URL (optional)</label><input id="portfolio-url" className="input" type="url" placeholder="https://your-company.com/document" value={form.portfolioUrl} onChange={e=>update('portfolioUrl',e.target.value)} /><small>Provide a named link, upload a document, or both.</small></div></div>
        <div className="document-list">
          {form.documents.length === 0 && <p className="document-empty">No documents uploaded yet. Add a company profile, portfolio, case study, or supporting document when available.</p>}
          {form.documents.map(doc => <div className="document-row" key={doc.id}>
            <FileText size={18} />
            <div className="document-row-copy">
              <strong>{doc.name}</strong>
              <span>{doc.category} · {doc.type} · {formatSize(doc.size || 0)}</span>
              <small>Available for individual selection in Outreach</small>
            </div>
            <button type="button" className="document-icon-action" title={`Replace ${doc.name}`} aria-label={`Replace ${doc.name}`} onClick={() => { setReplaceId(doc.id); replaceInput.current?.click(); }}><RefreshCw size={15} /></button>
            <button type="button" className="document-icon-action remove" title={`Remove ${doc.name}`} aria-label={`Remove ${doc.name}`} onClick={() => removeDocument(doc.id)}><X size={16} /></button>
          </div>)}
        </div>
        <input ref={replaceInput} type="file" className="visually-hidden-file" onChange={addFiles} accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.png,.jpg,.jpeg" />
        {fileError && <p className="file-error" role="alert">{fileError}</p>}
        <div className="form-note"><Check size={16} /> Documents are saved in your workspace and can be selected individually for each outreach email. No files are sent automatically.</div>
        <div className="form-actions">
          <button type="button" className="button button-ghost" onClick={() => navigate("/login")}><ArrowLeft size={16} /> Back</button>
          <Button type="submit" icon={ArrowRight}>Continue to ICP Builder</Button>
        </div>
      </form>
      <p className="privacy-note">Demo: workspace data and uploaded test files are stored in this browser only. Do not upload confidential documents.</p>
    </div>
  </div>;
}
