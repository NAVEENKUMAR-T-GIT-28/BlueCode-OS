import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { db } from "../../../infrastructure/database/supabase.js";
import { ok } from "../../../shared/helpers.js";
const run = promisify(execFile);
function personalize(template, row) {
  return template.replace(/\{\{(company|name|evidence|source)\}\}/g, (_,key) =>
    String(key === "source" ? row.evidence_url : row[key]));
}
async function sendBatch() {
  for (let i = 0; i < 10; i++) {
    const row = ok(await db.rpc("claim_campaign_delivery"));
    if (!row) return;
    let patch;
    try {
      const payload = {FromEmailAddress:row.address,Destination:{ToAddresses:[row.email]},
        Content:{Simple:{Subject:{Data:personalize(row.subject,row)},Body:{Text:{Data:personalize(row.body,row)}}}}};
      const {stdout} = await run("aws",["sesv2","send-email","--cli-input-json",JSON.stringify(payload),"--output","json"],{
        windowsHide:true,timeout:25000,env:{...process.env,AWS_MAX_ATTEMPTS:"1",AWS_CLI_AUTO_PROMPT:"off",AWS_PAGER:""}});
      patch = {status:"sent",provider_id:JSON.parse(stdout).MessageId};
    } catch { patch = {status:"review_required"}; }
    ok(await db.from("campaign_deliveries").update(patch).eq("id",row.id));
  }
}
export function startCampaignWorker() {
  if (process.env.SES_BATCH_ENABLED !== "true") return;
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try { await sendBatch(); } catch { console.error("Campaign batch interrupted. Inspect campaign deliveries."); }
    finally { running = false; }
  },15*60*1000).unref();
}
