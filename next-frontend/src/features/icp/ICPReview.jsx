"use client";
import { ArrowLeft, ArrowRight, CheckCircle2, Edit3, Globe2, Sparkles, Target, Users, XCircle } from "lucide-react";
import { useState } from "react";
import {useRouter} from "next/navigation";

import { Button, DemoNotice, Pill } from "../../shared/components/ui/UI.jsx";
const founderLogo = "/bluecode-logo.png";
export default function ICPReview({startup, icp, approveIcp, manageIcp, writable=false, readOnly=false}) {
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const router = useRouter();

  if (!icp) return <div className="standalone"><h2>No ICP draft yet</h2><button className="button button-primary" onClick={() => router.push(manageIcp?(icp?"/icp-builder?profile="+encodeURIComponent(icp.id)+"&mode=edit":"/icp-builder"):"/onboarding/icp")}>Build an ICP</button></div>;
  const industries = Array.isArray(icp.industries) && icp.industries.length
    ? icp.industries
    : (Array.isArray(icp.discoveryCriteria?.industry) ? icp.discoveryCriteria.industry : icp.discoveryCriteria?.industries || []);
  const roles = Array.isArray(icp.roles) && icp.roles.length
    ? icp.roles
    : (Array.isArray(icp.discoveryCriteria?.decisionMakerRoles) ? icp.discoveryCriteria.decisionMakerRoles : icp.discoveryCriteria?.roles || []);
  const companySize = icp.size || icp.discoveryCriteria?.employeeRange || "Not specified";
  const geography = icp.geography || icp.discoveryCriteria?.geography || "Not specified";
  const targetProblem = icp.painPoints || icp.discoveryCriteria?.targetProblem || "Not specified";
  const targetCompanyTypes = icp.targetCompanyTypes || icp.discoveryCriteria?.targetCompanyTypes || "Not specified";
  const approve = async () => {
    if(saving)return;
    setSaving(true);
    try {await approveIcp();} catch(err){setSaving(false);setError(err.message);return;}
    router.push(manageIcp?"/icp-builder?profile="+encodeURIComponent(icp.id):"/onboarding/booking");
  };
  return <div className={readOnly?"icp-saved-summary":"setup-page"}>
    {!manageIcp && <div className="setup-top"><a className="brand" href="/login"><div className="brand-mark">
  <img src={founderLogo} alt="BlueCode-OS logo" />
</div><div><strong>BlueCode-OS</strong><span>ICP review</span></div></a><span className="step-count">STEP 3 OF 3</span></div>}
    {!manageIcp && <div className="setup-progress"><span style={{ width: "100%" }} /></div>}
    <div className={readOnly?"icp-saved-inner":"setup-container wide"}>
      {!readOnly&&<>
      <div className="setup-step-kicker"><span>03</span> REVIEW BEFORE APPROVAL</div>
      <h1>Your proposed ideal customer profile.</h1>
      <p className="setup-intro">Review your targeting criteria. After approval, you’ll add a booking link so interested prospects can request a conversation.</p>
      <div className="generated-banner"><div className="generated-spark"><Sparkles size={21} /></div><div><strong>ICP draft prepared</strong><p>Based on your startup context and selected criteria. You remain in control of approval.</p></div><Pill tone="blue">Draft</Pill></div></>}
      <div className="icp-preview-card">
        <div className="icp-preview-head"><div><span className="eyebrow">{readOnly?(icp.is_approved===true?"APPROVED PROFILE":"SAVED PROFILE"):"PROFILE NAME"}</span><h2>{icp.name || "Primary ICP"}</h2><p>{startup.companyName || "Your startup"} · {icp.objective}</p></div><button className="button button-secondary" disabled={!writable} onClick={() => router.push(manageIcp?(icp?"/icp-builder?profile="+encodeURIComponent(icp.id)+"&mode=edit":"/icp-builder"):"/onboarding/icp")}><Edit3 size={15} /> {readOnly?"Edit ICP":"Edit criteria"}</button></div>
        <div className="icp-preview-grid">
          {readOnly&&<h3 className="icp-summary-section">Company targeting</h3>}
          <div className="icp-detail"><div className="icp-detail-icon"><Building2Icon /></div><span>INDUSTRIES</span><div className="tag-wrap">{industries.length ? industries.map(x => <Pill key={x} tone="blue">{x}</Pill>) : <span className="icp-review-empty">No industries selected</span>}</div></div>
          <div className="icp-detail"><div className="icp-detail-icon"><Users size={18} /></div><span>COMPANY SIZE</span><strong>{companySize}</strong></div>
          <div className="icp-detail"><div className="icp-detail-icon"><Globe2 size={18} /></div><span>GEOGRAPHY</span><strong>{geography}</strong></div>
          <div className={readOnly?"icp-detail":"icp-detail full"}><div className="icp-detail-icon"><Users size={18} /></div><span>TARGET BUYER ROLES</span><div className="tag-wrap">{roles.length ? roles.map(x => <Pill key={x}>{x}</Pill>) : <span className="icp-review-empty">No decision-maker roles selected</span>}</div></div>
          <div className={readOnly?"icp-detail":"icp-detail full"}><span>TARGET COMPANY TYPES</span><p>{targetCompanyTypes}</p></div>
          {readOnly&&<h3 className="icp-summary-section">Customer needs</h3>}
          <div className="icp-detail full"><span>TARGET CUSTOMER PROBLEM</span><p>{targetProblem}</p></div>
          {readOnly&&<h3 className="icp-summary-section">Startup context</h3>}
          <div className={readOnly?"icp-detail":"icp-detail full"}><span>YOUR PRODUCT / SERVICE</span><p>{startup.product || "Not specified"}</p></div>
          <div className={readOnly?"icp-detail":"icp-detail full"}><span>PROBLEM YOUR PRODUCT SOLVES</span><p>{startup.problemSolved || "Not specified"}</p></div>
          <div className={readOnly?"icp-detail":"icp-detail full"}><span>COMPANY WEBSITE</span><p>{startup.website || "Not provided"}</p></div>
          <div className={readOnly?"icp-detail":"icp-detail full"}><span>SUPPORTING DOCUMENTS</span><p>Deferred during onboarding</p></div>
        </div>
        {readOnly&&icp.is_approved!==true&&<div className="form-actions"><button className="button button-secondary" onClick={()=>router.push(`/icp-review?profile=${encodeURIComponent(icp.id)}`)}>Review draft</button></div>}
        {!readOnly&&<><div className="icp-review-note"><CheckCircle2 size={17} /><span>Approval makes these criteria active for your workspace.</span></div>
        {error&&<p role="alert">{error}</p>}<div className="form-actions"><button className="button button-ghost" onClick={() => router.push(manageIcp?(icp?"/icp-builder?profile="+encodeURIComponent(icp.id)+"&mode=edit":"/icp-builder"):"/onboarding/icp")}><ArrowLeft size={16} /> Back to builder</button><Button disabled={saving||!writable} onClick={approve} icon={ArrowRight}>{manageIcp?"Approve ICP":"Approve ICP & set up meeting link"}</Button></div></>}
      </div>
    </div>
  </div>;
}
function Building2Icon() { return <Target size={18} />; }
