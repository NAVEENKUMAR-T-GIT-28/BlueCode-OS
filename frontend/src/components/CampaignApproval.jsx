import { useState } from "react";
import { post } from "../api";

export default function CampaignApproval() {
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  async function approve(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try { await post("/outreach/campaign-templates",fields); setMessage("Approved for this billing cycle."); }
    catch(error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <details className="panel"><summary>Approve a monthly campaign template</summary>
    <p>This approval sets the monthly customer limit for future Amazon SES batches. SES batch delivery is coming soon. Approved individual drafts can be sent manually through Gmail. Include {"{{evidence}}"} in the body. Use {"{{name}}, {{company}}, {{source}}"} to personalize it.</p>
    <form onSubmit={approve}><label>Campaign subject<input className="input" name="subject" maxLength={200} required /></label>
    <label>Campaign body<textarea className="input" name="body" maxLength={4000} required /></label>
    <button className="button button-primary" disabled={busy}>Save monthly approval</button></form>
    <p role="status">{message}</p></details>;
}
