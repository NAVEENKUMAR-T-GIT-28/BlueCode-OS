"use client";
import WorkspaceSkeleton from "../../shared/components/ui/WorkspaceSkeleton.jsx";
import { LoadingState, StateMessage } from "../../shared/components/ui/AsyncStates.jsx";

import {useDiscoveryRead as useFounderRead} from "../discovery/discovery-api.js";
import {useAuth} from "../auth/AuthProvider.jsx";
import {settingsRecord} from "./mutation-policy.mjs";
import {settingsPayload} from "./settings-api.js";
import MailboxSettings from "./MailboxSettings.jsx";
import { useState,useRef } from "react";
import {
  ArrowUpRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Link2,
  Save,
  ShieldCheck,
  Users,
  LockKeyhole,
  Mail,
  Search,
  Sparkles,
} from "lucide-react";


import { PageHeader, Pill } from "../../shared/components/ui/UI.jsx";



import {PhoneField,CompanyFields} from "../../shared/components/forms/ProfileFields.jsx";
import {fitOffering,validPhone,splitPhone} from "../../shared/validation/profileFields.js";

export default function SettingsPage() {
  const request=useFounderRead('/settings');
  const auth=useAuth();
  if(request.enabled&&!settingsRecord(request.data))return (!request.loading?<StateMessage kind="error" title="Settings unavailable" action={<button onClick={request.retry}>Retry</button>}/>:<WorkspaceSkeleton view="settings"/>);
  return <SettingsForm key={JSON.stringify(request.data??{})} base={request.data??{}} refresh={request.retry} auth={auth}/>;
}
function SettingsForm({base,refresh,auth}) {
  const {startup={},account={},bookingUrl='',notificationPreferences={}}=base;
  const saveStatus='Saved';
  const lock=useRef(false);
  const enabled=typeof auth.settingsAction==='function'&&settingsRecord(base);
  const [company, setCompany] = useState({ ...startup });
  const [management,setManagement]=useState(null);
  const [managementResult,setManagementResult]=useState("");
  const [user, setUser] = useState({ ...account, designation:account.designation||startup.designation||"", mobileNumber:account.mobileNumber||startup.mobileNumber||"", contactEmail:account.contactEmail??startup.contactEmail??"" });
  const [link, setLink] = useState(bookingUrl);
  const [saving,setSaving]=useState(false);
  const [saved, setSaved] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [preferences, setPreferences] = useState({...notificationPreferences});
  const offering=fitOffering(company);
  const demo = false;
  const integrations = useFounderRead('/ready');
  const localProviders = integrations.data?.localProviders;
  const hunter = localProviders?.hunter;
  const waiting = integrations.loading ? 'Checking…' : 'Unavailable';
  const validLink = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:";
    } catch {
      return false;
    }
  };

  const save = async () => {
    if(!enabled||lock.current)return;
    setSaved(false);
    if (!user.name?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.contactEmail || user.email || "")) { setLinkError("Enter a founder name and valid contact email."); return; }
    if (company.industry === "Other" && !company.customIndustry?.trim()) {setLinkError("Specify your industry.");return;}
    if (!validPhone(user.mobileNumber,company.country)) {setLinkError("Enter a valid mobile number.");return;}
    if ((company.product!==startup.product || company.problemSolved!==startup.problemSolved) && offering.error) {setLinkError(offering.error);return;}
    if (link!==bookingUrl && !validLink(link)) {
      setLinkError(
        "Enter a complete HTTPS booking URL before saving."
      );
      return;
    }

    setLinkError("");
    if((company.portfolioUrl || company.portfolioLinkName) && (!(company.portfolioLinkName ?? (company.portfolioUrl ? "Portfolio" : "")).trim() || !/^https?:\/\/[^\s]+$/i.test(company.portfolioUrl || ""))){setLinkError("Enter a link name and a valid HTTP or HTTPS URL.");return;}
    lock.current=true;setSaving(true);
    try {const result=await auth.settingsAction(base,settingsPayload(base,company,user,link,preferences));if(!result.saved)return;setSaved(true);const refreshed=await refresh();if(!refreshed?.data||refreshed.error)setLinkError('Settings saved, but refresh could not be confirmed. Reload before editing again.');}
    catch(error){setLinkError(error.message);return;}
    finally{lock.current=false;setSaving(false); }

  };

  return (
    <div className="account-settings-page">
      <PageHeader
        eyebrow="WORKSPACE CONFIGURATION"
        title="Account settings"
        description="Manage your personal profile, company information, notifications and integrations."
        action={
          <button
            className="button button-primary"
            disabled={!enabled||saving} onClick={save}
          >
            <Save size={16} />
            {saving?'Saving…':'Save settings'}
          </button>
        }
      />

      {!enabled && <p role="status">Settings editing is unavailable in this mode.</p>}
      {linkError && <p className="auth-error" role="alert">{linkError}</p>}
      {saved && (
        <div className="save-success">
          <CheckCircle2 size={17} />
          {saveStatus === "Saved" ? "Settings saved." : saveStatus || "Saving settings…"}
        </div>
      )}

      <div className="settings-layout">
        <div className="settings-main">
          {/* Founder Profile */}
          <section className="panel settings-panel">
            <div className="settings-section-title">
              <div className="section-icon">
                <Users size={19} />
              </div>

              <div>
                <h2>Personal profile</h2>
                <p>
                  Basic details shown in your workspace.
                </p>
              </div>
            </div>

            <div className="form-grid" style={{marginTop:16}}>{[['name','Founder name','text'],['designation','Designation','text'],['contactEmail','Contact email','email']].map(([key,label,type])=><div className="form-field" key={key}><label>{label}</label><input className="input" type={type} value={user[key]||''} onChange={e=>setUser(v=>({...v,[key]:e.target.value}))}/></div>)}<PhoneField value={user.mobileNumber} country={company.country} onChange={v=>setUser(u=>({...u,mobileNumber:v}))}/></div>

          </section>

          {/* Company Profile */}
          <section className="panel settings-panel">
            <div className="settings-section-title">
              <div className="section-icon">
                <Building2 size={19} />
              </div>

              <div>
                <h2>Company information</h2>
                <p>
                  Startup context for ICP fit and
                  personalization.
                </p>
              </div>
            </div>

            <div className="form-grid" style={{marginTop:16}}>{[['companyName','Company name','text'],['website','Company website','url']].map(([key,label,type])=><div className="form-field" key={key}><label>{label}</label><input className="input" type={type} value={company[key]||''} onChange={e=>setCompany(v=>({...v,[key]:e.target.value}))}/></div>)}<CompanyFields data={company} update={(key,value)=>setCompany(v=>({...v,[key]:value}))}/></div>
            <div className="form-grid" style={{marginTop:20}}>
              <div className="form-field">
                <label>Target geography</label>
                <select
                  className="input"
                  value={company.geography || ""}
                  onChange={(e) =>
                    setCompany((s) => ({
                      ...s,
                      geography: e.target.value,
                    }))
                  }
                >
                  <option value="">Not specified</option>
                  {company.geography&&!['India','India and Southeast Asia','North America','United Kingdom','Global'].includes(company.geography)&&<option>{company.geography}</option>}
                  <option>India</option>
                  <option>India and Southeast Asia</option>
                  <option>North America</option>
                  <option>United Kingdom</option>
                  <option>Global</option>
                </select>
              </div>

              <div className="form-field full-field">
                <label>Product description</label>
                <textarea
                  className="input textarea"
                  rows={3}
                  value={company.product || ""}
                  onChange={(e) =>
                    setCompany((s) => ({
                      ...s,
                      product: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="form-field full-field">
                <label htmlFor="problemSolved">Problem your product or service solves</label>
                <textarea id="problemSolved" className="input textarea" rows={3} value={company.problemSolved??''}
                  onChange={e=>setCompany(s=>({...s,problemSolved:e.target.value}))}/>
                <small aria-live="polite" className="field-help">ICP fit uses both descriptions and one line break · {offering.count}/600. {offering.error}</small>
                <small>Changes apply to future evaluations. Existing results retain their original input.</small>
              </div>
              <div className="form-field full-field"><label>Link name</label><input className="input" value={company.portfolioLinkName??(company.portfolioUrl?"Portfolio":"")} onChange={e=>setCompany(s=>({...s,portfolioLinkName:e.target.value}))}/></div><div className="form-field full-field"><label>Any Applicable Link — URL</label><input className="input" type="url" value={company.portfolioUrl||""} onChange={e=>setCompany(s=>({...s,portfolioUrl:e.target.value}))}/></div>
              <div className="form-field full-field">
                <label>Sales objective</label>
                <input
                  className="input"
                  value="Book Qualified Discovery Conversations"
                  readOnly
                  aria-readonly="true"
                />
              </div>
            </div>
          </section>

          {/* Meeting Booking Link */}
          <section className="panel settings-panel">
            <div className="settings-section-title">
              <div className="section-icon">
                <CalendarDays size={19} />
              </div>

              <div>
                <h2>Meeting booking link</h2>
                <p>
                  Required workspace setting used for meeting
                  suggestions.
                </p>
              </div>

              <Pill tone={validLink(link) ? "green" : "orange"}>
                {validLink(link) ? "Link added" : "Required"}
              </Pill>
            </div>

            <div className="form-field">
              <label>Calendly or custom booking URL</label>

              <div className="input-with-icon">
                <Link2 size={17} />

                <input
                  className="input"
                  type="url"
                  placeholder="https://calendly.com/your-name/intro"
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    setLinkError("");
                  }}
                />
              </div>


              <small className="field-help">
                Use a complete HTTPS URL for your booking page.
              </small>
            </div>

            {link && validLink(link) && (
              <div className="booking-preview">
                <CheckCircle2 size={16} />
                <span>Secure URL format looks valid.</span>

                <a
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open booking link"
                >
                  <ArrowUpRight size={15} />
                </a>
              </div>
            )}
          </section>


          </div>

        <aside className="settings-side">
          {/* Integrations */}
          <section className="panel settings-panel integration-settings-panel">
            <div className="settings-section-title integration-settings-heading">
              <div className="section-icon">
                <ShieldCheck size={19} />
              </div>
              <div>
                <h2>Integrations</h2>
                <p className="integration-intro">
                  Discovery services are managed centrally by BlueCode. You do not need to connect a separate data-provider account.
                </p>
              </div>
            </div>

            <div className="integration-row">
              <div className="integration-logo ai-logo">H</div>
              <div className="integration-copy">
                <strong>Hunter.io</strong>
                <span className="integration-description">
                  {localProviders ? 'Search for companies from Prospects. Paid contact searches are disabled in local development.' : 'Company discovery is managed by Blue Code.'}
                </span>
              </div>
              <Pill tone={hunter==='ready'?'high':'orange'}>{demo?'Demo':!hunter?waiting:
                ['used','reserved'].includes(localProviders?.hunter)?'Search requested':hunter==='ready'?'Ready':'Locked'}</Pill>
            </div>

            <div className="integration-row">
              <div className="integration-logo ai-logo">AI</div>
              <div className="integration-copy">
                <strong>AI intelligence</strong>
                <span className="integration-description">
                  Supports prospect qualification and drafting for outreach and follow-ups.
                </span>
              </div>
              <Pill>{demo?'Demo':!localProviders?waiting:localProviders.ollama==='available'?'Ollama':'Disabled'}</Pill>
            </div>
          </section>
          {!demo && <MailboxSettings delivery={localProviders?.delivery} />}
        </aside>
      </div>

      <section className="panel settings-panel" style={{marginTop:20}}><h2>Notification preferences</h2><p>Manage the notifications you receive.</p>
      {[["campaignCompletion","Campaign completion notifications","Receive updates when your campaigns are completed."],["subscriptionReminders","Subscription and payment reminders","Receive reminders about renewals and upcoming payments."]].map(([key,label,description])=><label key={key} className="preference-row"><span><strong>{label}</strong><small className="field-help">{description}</small></span><input className="preference-switch" role="switch" type="checkbox" aria-label={label} checked={preferences[key]===true} onChange={e=>{const next={...preferences,[key]:e.target.checked};setPreferences(next);setSaved(false);}}/></label>)}
      </section>
      <section className="panel settings-panel" style={{marginTop:20}}><h2>Account management</h2>{[['Deactivate','Temporarily disable your account and pause campaign activity.'],['Delete','Request permanent deletion of your account, subject to retention requirements.']].map(([action,description])=><div className="preference-row" key={action}><span><strong>{action} account</strong><small className="field-help">{description}</small></span><button type="button" className="button button-secondary" style={action==='Delete'?{color:'#b42318',borderColor:'#b42318'}:{}} onClick={()=>{setManagementResult("");setManagement(action);}}>{action} account</button></div>)}{management&&<div role="dialog" aria-label={`${management} account confirmation`} className="panel" style={{padding:16,marginTop:12}}><strong>{management} account?</strong><p>{management === "Delete" ? "Permanent deletion is irreversible, subject to retention requirements." : "Deactivation would pause campaign activity and disable account access."} {demo ? "This is a simulation only; no account data will change." : "Secure backend verification is required."}</p><div style={{display:"flex",gap:12,flexWrap:"wrap"}}><button className="button button-secondary" onClick={()=>setManagement(null)}>Cancel</button><button className="button button-primary" disabled={!demo} onClick={()=>{setManagementResult(`${management} confirmation simulated. No account changes were made.`);setManagement(null);}}>Confirm {management.toLowerCase()}</button></div></div>}{managementResult&&<p role="status">{managementResult}</p>}</section>

    </div>
  );
}
