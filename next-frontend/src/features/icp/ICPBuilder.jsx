"use client";
import { StateMessage } from "../../shared/components/ui/AsyncStates.jsx";
import { ArrowLeft, ArrowRight, Check, CircleHelp, Sparkles, Target } from "lucide-react";
import "./ICPWorkspace.css";
import { useState } from "react";
import {liveApiEnabled} from '../../config/passive.js';
import {sampleCriteria} from '../demo.mjs';
import ICPReview from "./ICPReview.jsx";
import {useRouter} from "next/navigation";
import { criteriaPayload, bands, types } from "./icp-api.js";
import { fitOffering } from "../../shared/validation/profileFields.js";
import { Button } from "../../shared/components/ui/UI.jsx";
const founderLogo = "/bluecode-logo.png";

const OBJECTIVE = "Book Qualified Discovery Conversations";
const industries = ["B2B SaaS", "Technology", "IT Services", "FinTech", "Healthcare", "Education", "Manufacturing", "Retail", "Logistics", "FMCG", "Business Services", "Other"];
const roles = ["Founder", "CEO", "CTO", "CMO", "VP", "HR Manager", "HR Director", "Operations Manager", "COO", "Head of Operations", "Other"];

export default function ICPBuilder({startup, account, icp, saveIcp, manageIcp, icpProfiles, icpCapacity, canCreateIcp, selectedIcp, editing=false, writable=false, approveIcp}) {
  const router = useRouter();
  const savedForm = icp || {};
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
    let finalIcp;
    try {finalIcp=criteriaPayload({...form,industries:finalIndustries,roles:finalRoles,exclusions:icp?.exclusions},startup);} catch(err){setValidationError(err.message);return;}
    if(saving)return;
    setSaving(true);
    let saved;
    try {saved=await saveIcp(finalIcp); } catch(err){setSaving(false);setValidationError(err.message);return;}
    router.push(manageIcp?`/icp-review?profile=${saved.id}`:"/onboarding/icp-review");
  };

  return <div className={`setup-page ${manageIcp?"icp-workspace":""}`}>
    {!manageIcp && <div className="setup-top"><a className="brand" href="/login"><div className="brand-mark">
      <img src={founderLogo} alt="BlueCode-OS logo" />
    </div><div><strong>BlueCode-OS</strong><span>Ideal customer profile</span></div></a><span className="step-count">STEP 2 OF 3</span></div>}
    {!manageIcp && <div className="setup-progress"><span style={{ width: "66.66%" }} /></div>}
    <div className="setup-container wide">
      <div className="setup-step-kicker">{!manageIcp&&<span>02</span>} {manageIcp?"CUSTOMER TARGETING":"DEFINE YOUR IDEAL CUSTOMER"}</div>
      <h1>Who should your team focus on?</h1>
      <p className="setup-intro">Choose the industries, company size, location and decision-makers that best match your offer.</p>

      {manageIcp && <section className="form-card icp-library"><div className="icp-library-head"><div><h2>Saved ICP profiles</h2><p>{icpProfiles.length} used · {icpCapacity==null?'Capacity unavailable':`${icpCapacity} plan limit`}</p></div><button type="button" className="button button-primary" disabled={!canCreateIcp||saving} onClick={()=>router.push('/icp-builder?profile=new')}>Create ICP</button></div><div className="icp-library-grid">{icpProfiles.map(i=><button type="button" key={i.id} aria-pressed={icp?.id===i.id} className="icp-profile-option" onClick={()=>router.push(`/icp-builder?profile=${encodeURIComponent(i.id)}`)}><strong>{i.name}</strong><span>{i.is_approved?'Approved':'Draft'} · {i.geography||'Geography unavailable'}</span></button>)}</div>{!icpProfiles.length&&<StateMessage title="No saved profiles yet" detail="Create an ICP when plan capacity is available."/>}{selectedIcp==='new'&&canCreateIcp&&<p>Creating a new ICP profile</p>}{!canCreateIcp&&<p>Additional profiles require confirmed available plan capacity.</p>}{selectedIcp&&selectedIcp!=='new'&&!icp&&<p role="alert">Selected profile not found. Choose a saved profile.</p>}</section>}

      {manageIcp&&icp&&!editing&&<ICPReview startup={startup} icp={icp} manageIcp readOnly writable={writable} approveIcp={approveIcp}/>}
      {(!manageIcp||(icp&&editing)||(selectedIcp==='new'&&canCreateIcp))&&<form className="form-card" onSubmit={submit}>
        <div className="form-card-heading"><div className="section-icon"><Target size={19} /></div><div><h2>Ideal customer profile</h2>{liveApiEnabled&&writable&&<button type="button" className="button button-secondary" disabled={saving} onClick={()=>{setForm({...form,...sampleCriteria()});setCustomIndustryInput('');setCustomRoleInput('');setValidationError('');}}>Fill sample data</button>}<p>Only the essential criteria used to match relevant companies.</p></div></div>
        <div className="form-grid">{manageIcp&&<h3 className="icp-group-title full-field">Company targeting</h3>}<div className={`form-field ${manageIcp?"full-field":""}`}><label htmlFor="profile-name">ICP profile name</label><input id="profile-name" className="input" required maxLength={100} value={form.name} onChange={e=>update("name",e.target.value)}/></div>
          <div className="form-field full-field">
            <label>Target industries <span>*</span></label>
            <div className="choice-grid">{industries.map(item => <button type="button" key={item} aria-pressed={form.industries.includes(item)} className={`choice-chip ${form.industries.includes(item) ? "choice-selected" : ""}`} onClick={() => toggle("industries", item)}>{form.industries.includes(item) && <Check size={14} />}{item}</button>)}</div>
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

          {manageIcp&&(<div className="form-field full-field">
            <label htmlFor="target-company-types">What types of companies do you want to contact as potential customers?</label>
            <select id="target-company-types" className="input" required value={form.targetCompanyTypes} onChange={e=>update("targetCompanyTypes",e.target.value)}><option value="">Select legal company type</option>{form.targetCompanyTypes&&!types.includes(form.targetCompanyTypes)&&<option value={form.targetCompanyTypes} disabled>{form.targetCompanyTypes} (review required)</option>}{types.map(t=><option key={t}>{t}</option>)}</select>
            <small className="field-help">Current ICP fit requires one exact legal company type. Narrative criteria are not supported yet.</small>
          </div>)}
          {manageIcp&&<h3 className="icp-group-title full-field">Decision-makers</h3>}
          <div className="form-field full-field">
            <label>Target decision-maker roles <span>*</span></label>
            <div className="choice-grid">{roles.map(item => <button type="button" key={item} aria-pressed={form.roles.includes(item)} className={`choice-chip ${form.roles.includes(item) ? "choice-selected" : ""}`} onClick={() => toggle("roles", item)}>{form.roles.includes(item) && <Check size={14} />}{item}</button>)}</div>
            <div className="custom-add custom-values-input">
              <input className="input" value={customRoleInput} onChange={e => { setCustomRoleInput(e.target.value); updateTypedValues("roles", e.target.value); }} onBlur={() => { const normalized = parseTypedValues(customRoleInput).join(", "); setCustomRoleInput(normalized); updateTypedValues("roles", normalized); }} placeholder="Type another decision-maker role (use commas for multiple roles)" aria-label="Additional decision-maker roles" />
            </div>
            {form.roles.filter(item => !roles.includes(item)).length > 0 && <div className="tag-wrap icp-custom-selected-values">{form.roles.filter(item => !roles.includes(item)).map(item => <span className="choice-chip choice-selected" key={item}><Check size={13} />{item}</span>)}</div>}
          </div>

          {!manageIcp&&(<div className="form-field full-field">
            <label htmlFor="target-company-types">What types of companies do you want to contact as potential customers?</label>
            <select id="target-company-types" className="input" required value={form.targetCompanyTypes} onChange={e=>update("targetCompanyTypes",e.target.value)}><option value="">Select legal company type</option>{form.targetCompanyTypes&&!types.includes(form.targetCompanyTypes)&&<option value={form.targetCompanyTypes} disabled>{form.targetCompanyTypes} (review required)</option>}{types.map(t=><option key={t}>{t}</option>)}</select>
            <small className="field-help">Current ICP fit requires one exact legal company type. Narrative criteria are not supported yet.</small>
          </div>)}
          {manageIcp&&<h3 className="icp-group-title full-field">Customer requirements</h3>}
          <div className="form-field full-field">
            <label>What problem should your target companies ideally be facing? <span>*</span></label>
            <textarea className="input textarea" rows={3} required maxLength={2000} value={form.painPoints} onChange={e => update("painPoints", e.target.value)} placeholder="Describe the business challenge your product or service can help solve." />
          </div>
        </div>

        <div className="objective-fixed"><strong>Sales objective</strong><span>{OBJECTIVE}</span></div>
        <div className="form-note"><CircleHelp size={16} /> Advanced trigger, buying signal and intent evaluation is deferred. Current qualification uses ICP fit and verified company evidence only.</div>
        {validationError && <p className="file-error" role="alert">{validationError}</p>}
        <div className="form-actions">
          <button type="button" className="button button-ghost" onClick={() => router.push(manageIcp?(icp?`/icp-builder?profile=${encodeURIComponent(icp.id)}`:"/icp-builder"):"/onboarding")}><ArrowLeft size={16} /> {manageIcp?"Cancel":"Back"}</button>
          <Button disabled={saving||!writable} type="submit" icon={Sparkles}>{manageIcp?"Save ICP draft":"Generate ICP draft"}</Button>
        </div>
      </form>}
    </div>
  </div>;
}
