import { ArrowLeft, ArrowRight, Check, CircleHelp, Sparkles, Target } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { usePrototype } from "../context/PrototypeContext";
import { fitOffering } from "../lib/profileFields";
import { Button } from "../components/UI";
import founderLogo from "../assets/founder-logo.png";

const OBJECTIVE = "Book Qualified Discovery Conversations";
const industries = ["B2B SaaS", "Technology", "IT Services", "FinTech", "Healthcare", "Education", "Manufacturing", "Retail", "Logistics", "FMCG", "Business Services", "Other"];
const bands = ["1-10","11-50","51-200","201-500","501-1000","1001-5000","5001-10000","10001+"];
const types = ["educational","educational institution","government agency","non profit","partnership","privately held","public company","self employed","self owned","sole proprietorship"];
const roles = ["Founder", "CEO", "CTO", "CMO", "VP", "HR Manager", "HR Director", "Operations Manager", "COO", "Head of Operations", "Other"];

export default function ICPBuilder() {
  const navigate = useNavigate();
  const { startup, account, icp, icpDraft, updateIcpDraft, saveIcp, manageIcp, icpProfiles, icpCapacity, canCreateIcp, selectedIcp } = usePrototype();
  const savedForm = manageIcp ? icp || {} : icpDraft || icp || {};
  const [form, setForm] = useState(() => ({
    name: savedForm.name || account?.name?.trim() || "Primary ICP",
    industries: Array.isArray(savedForm.industries) ? savedForm.industries : [],
    size: savedForm.size || "",
    geography: savedForm.geography || startup.geography || "India",
    roles: Array.isArray(savedForm.roles) ? savedForm.roles : [],
    painPoints: savedForm.painPoints || "",
    targetCompanyTypes: savedForm.targetCompanyTypes || "",
    objective: OBJECTIVE
  }));
  const [saving,setSaving]=useState(false);
  const [validationError, setValidationError] = useState("");
  const [customIndustryInput, setCustomIndustryInput] = useState(() => (savedForm.industries || []).filter(item => !industries.includes(item)).join(", "));
  const [customRoleInput, setCustomRoleInput] = useState(() => (savedForm.roles || []).filter(item => !roles.includes(item)).join(", "));

  const persist = next => {
    setForm(next);
    if (import.meta.env.VITE_USE_MOCK === "true") updateIcpDraft({
      ...next,
      objective: OBJECTIVE,
      companyDocuments: startup.documents || [],
      discoveryCriteria: {
        industry: next.industries,
        geography: next.geography,
        employeeRange: next.size,
        decisionMakerRoles: next.roles,
        targetProblem: next.painPoints,
        targetCompanyTypes: next.targetCompanyTypes,
        companyDescription: startup.product || "",
        problemSolved: startup.problemSolved || ""
      }
    });
  };
  const update = (key, value) => persist({ ...form, [key]: value });
  const toggle = (key, value) => update(key, form[key].includes(value)
    ? form[key].filter(item => item !== value)
    : [...form[key], value]);
  const parseTypedValues = value => [...new Set(String(value || "")
    .split(/[,;\n]/)
    .map(item => item.trim().replace(/\s+/g, " "))
    .filter(Boolean))];
  const updateTypedValues = (key, value) => {
    const presets = key === "industries" ? industries : roles;
    const typed = parseTypedValues(value);
    update(key, [...new Set([...form[key].filter(item => presets.includes(item)), ...typed])]);
  };

  const submit = async event => {
    event.preventDefault();
    if (!form.industries.length) {
      setValidationError("Select at least one target industry.");
      return;
    }
    if (!form.roles.length) {
      setValidationError("Select at least one target decision-maker role.");
      return;
    }
    if (!form.geography.trim() || !form.painPoints.trim()) {
      setValidationError("Enter the target geography and the problem your ideal customers may be facing.");
      return;
    }
    // Commit any text still in the custom-value fields before saving the ICP.
    const finalIndustries = [...new Set([...form.industries, ...parseTypedValues(customIndustryInput)])];
    const finalRoles = [...new Set([...form.roles, ...parseTypedValues(customRoleInput)])];
    const warning=fitOffering(startup).error;
    if(warning || finalIndustries.length>10 || !bands.includes(form.size) || !types.includes(form.targetCompanyTypes)) {
      setValidationError(warning || 'Choose at most 10 industries, one employee band and one legal company type.');
      return;
    }
    const finalIcp = {
      ...form,
      industries: finalIndustries,
      roles: finalRoles,
      name: form.name.trim(),
      objective: OBJECTIVE,
      companyDocuments: startup.documents || [],
      generatedAt: new Date().toISOString(),
      discoveryCriteria: {
        industry: finalIndustries,
        industries: finalIndustries,
        geography: form.geography,
        employeeRange: form.size,
        decisionMakerRoles: finalRoles,
        roles: finalRoles,
        targetProblem: form.painPoints,
        targetCompanyTypes: form.targetCompanyTypes,
        companyDescription: startup.product || "",
        problemSolved: startup.problemSolved || ""
      }
    };
    if (import.meta.env.VITE_USE_MOCK === "true") updateIcpDraft(finalIcp);
    if(saving)return;
    setSaving(true);
    let saved;
    try {saved=await saveIcp(finalIcp); } catch(err){setSaving(false);setValidationError(err.message);return;}
    navigate(manageIcp?`/icp-review?profile=${saved.id}`:"/icp-review");
  };

  return <div className="setup-page">
    <div className="setup-top"><a className="brand" href="/login"><div className="brand-mark">
      <img src={founderLogo} alt="BlueCode-OS logo" />
    </div><div><strong>BlueCode-OS</strong><span>Ideal customer profile</span></div></a><span className="step-count">STEP 2 OF 3</span></div>
    <div className="setup-progress"><span style={{ width: "66.66%" }} /></div>
    <div className="setup-container wide">
      <div className="setup-step-kicker"><span>02</span> DEFINE YOUR IDEAL CUSTOMER</div>
      <h1>Who should your team focus on?</h1>
      <p className="setup-intro">Choose the industries, company size, location and decision-makers that best match your offer.</p>

      {manageIcp && <div className="form-card"><div className="form-field"><label htmlFor="icp-select">Saved ICP profiles — {icpProfiles.length} used{icpCapacity?` of ${icpCapacity}`:''}</label><select id="icp-select" className="input" value={selectedIcp==='new'?'new':icp?.id||''} onChange={e=>navigate(`/icp-builder?profile=${e.target.value}`)}><option value="" disabled>Select a profile</option>{icpProfiles.map(i=><option key={i.id} value={i.id}>{i.name} — {i.is_approved?'Approved':'Draft'}</option>)}{selectedIcp==='new'&&<option value="new">New ICP</option>}</select></div><button type="button" className="button button-secondary" disabled={!canCreateIcp||saving} onClick={()=>navigate('/icp-builder?profile=new')}>Create ICP</button>{!canCreateIcp&&<p>Additional profiles require available plan capacity.</p>}</div>}
      {(!manageIcp||icp||(selectedIcp==='new'&&canCreateIcp))&&<form className="form-card" onSubmit={submit}>
        <div className="form-card-heading"><div className="section-icon"><Target size={19} /></div><div><h2>Ideal customer profile</h2><p>Only the essential criteria used to match relevant companies.</p></div></div>
        <div className="form-grid"><div className="form-field"><label htmlFor="profile-name">ICP profile name</label><input id="profile-name" className="input" required maxLength={100} value={form.name} onChange={e=>update("name",e.target.value)}/></div>
          <div className="form-field full-field">
            <label>Target industries <span>*</span></label>
            <div className="choice-grid">{industries.map(item => <button type="button" key={item} className={`choice-chip ${form.industries.includes(item) ? "choice-selected" : ""}`} onClick={() => toggle("industries", item)}>{form.industries.includes(item) && <Check size={14} />}{item}</button>)}</div>
            <div className="custom-add custom-values-input">
              <input className="input" value={customIndustryInput} onChange={e => { setCustomIndustryInput(e.target.value); updateTypedValues("industries", e.target.value); }} onBlur={() => { const normalized = parseTypedValues(customIndustryInput).join(", "); setCustomIndustryInput(normalized); updateTypedValues("industries", normalized); }} placeholder="Type another industry (separate multiple entries with commas)" aria-label="Additional target industries" />
            </div>
            {form.industries.filter(item => !industries.includes(item)).length > 0 && <div className="tag-wrap icp-custom-selected-values">{form.industries.filter(item => !industries.includes(item)).map(item => <span className="choice-chip choice-selected" key={item}><Check size={13} />{item}</span>)}</div>}
          </div>

          <div className="form-field">
            <label>Target geography <span>*</span></label>
            <input className="input" value={form.geography} onChange={e => update("geography", e.target.value)} placeholder="One country, e.g. India or IN" maxLength={200} required />
          </div>
          <div className="form-field">
            <label htmlFor="target-company-size">Target company size <span>*</span></label>
            <select id="target-company-size" className="input" value={form.size} onChange={e=>update("size",e.target.value)} required><option value="">Select one employee band</option>{form.size&&!bands.includes(form.size)&&<option value={form.size} disabled>{form.size} (review required)</option>}{bands.map(b=><option key={b}>{b}</option>)}</select>

          </div>

          <div className="form-field full-field">
            <label>Target decision-maker roles <span>*</span></label>
            <div className="choice-grid">{roles.map(item => <button type="button" key={item} className={`choice-chip ${form.roles.includes(item) ? "choice-selected" : ""}`} onClick={() => toggle("roles", item)}>{form.roles.includes(item) && <Check size={14} />}{item}</button>)}</div>
            <div className="custom-add custom-values-input">
              <input className="input" value={customRoleInput} onChange={e => { setCustomRoleInput(e.target.value); updateTypedValues("roles", e.target.value); }} onBlur={() => { const normalized = parseTypedValues(customRoleInput).join(", "); setCustomRoleInput(normalized); updateTypedValues("roles", normalized); }} placeholder="Type another decision-maker role (use commas for multiple roles)" aria-label="Additional decision-maker roles" />
            </div>
            {form.roles.filter(item => !roles.includes(item)).length > 0 && <div className="tag-wrap icp-custom-selected-values">{form.roles.filter(item => !roles.includes(item)).map(item => <span className="choice-chip choice-selected" key={item}><Check size={13} />{item}</span>)}</div>}
          </div>

          <div className="form-field full-field">
            <label htmlFor="target-company-types">What types of companies do you want to contact as potential customers?</label>
            <select id="target-company-types" className="input" required value={form.targetCompanyTypes} onChange={e=>update("targetCompanyTypes",e.target.value)}><option value="">Select legal company type</option>{form.targetCompanyTypes&&!types.includes(form.targetCompanyTypes)&&<option value={form.targetCompanyTypes} disabled>{form.targetCompanyTypes} (review required)</option>}{types.map(t=><option key={t}>{t}</option>)}</select>
            <small className="field-help">Current ICP fit requires one exact legal company type. Narrative criteria are not supported yet.</small>
          </div>

          <div className="form-field full-field">
            <label>What problem should your target companies ideally be facing? <span>*</span></label>
            <textarea className="input textarea" rows={3} required maxLength={2000} value={form.painPoints} onChange={e => update("painPoints", e.target.value)} placeholder="Describe the business challenge your product or service can help solve." />
          </div>
        </div>

        <div className="objective-fixed"><strong>Sales objective</strong><span>{OBJECTIVE}</span></div>
        <div className="form-note"><CircleHelp size={16} /> Advanced trigger, buying signal and intent evaluation is deferred. Current qualification uses ICP fit and verified company evidence only.</div>
        {validationError && <p className="file-error" role="alert">{validationError}</p>}
        <div className="form-actions">
          <button type="button" className="button button-ghost" onClick={() => navigate(manageIcp?"/dashboard":"/startup-setup")}><ArrowLeft size={16} /> Back</button>
          <Button disabled={saving} type="submit" icon={Sparkles}>{manageIcp?"Save ICP draft":"Generate ICP draft"}</Button>
        </div>
      </form>}
    </div>
  </div>;
}
