import { readFile } from "node:fs/promises";
import { allInitialProspects, initialActivities } from "../../../../../frontend/src/data/mockData.js";
import { db } from "../../../infrastructure/database/supabase.js";
import { sha, prospectToDb } from "../shared/workspaceMap.js";

const demo = JSON.parse(await readFile(new URL("../../../../../frontend/src/mock-backend/demoData.json", import.meta.url), "utf8"));

const resultData = (result) => {
  if (result.error) throw result.error;
  return result.data;
};

export async function seedDemoWorkspace(startupId, userId) {
  const { count, error: countError } = await db.from("prospects").select("id", { count: "exact", head: true }).eq("startup_id", startupId);
  if (countError) throw countError;
  if (count > 0) return { seeded: false, reason: "workspace_has_data" };

  const workspace = demo.workspace;
  const sp = workspace.startup;
  resultData(await db.from("startups").update({
    company_name: sp.companyName,
    product: sp.product,
    geography: sp.geography,
    setup_complete: workspace.setupComplete,
    booking_url: workspace.bookingUrl,
    ui: {
      selectedPlan: workspace.selectedPlan,
      accountCreated: workspace.accountCreated,
      selectedProspectId: workspace.selectedProspectId,
      profile: {
        website: sp.website,
        problemSolved: sp.problemSolved,
        documents: sp.documents,
        trialCompleted: sp.trialCompleted,
        completedBillingMonths: sp.completedBillingMonths,
        portfolioUrl: sp.portfolioUrl || ""
      }
    }
  }).eq("id", startupId));

  const existingIcp = resultData(await db.from("icps").select("id").eq("startup_id", startupId)
    .order("created_at", { ascending: false }).limit(1).maybeSingle());
  const icp = {
    name: "Primary ICP",
    industries: workspace.icp.industries,
    company_size: workspace.icp.targetCompanySizes.join(", "),
    geography: workspace.icp.targetLocations.join(", "),
    roles: workspace.icp.roles,
    pain_points: workspace.icp.painPoints,
    exclusions: "",
    is_approved: workspace.icpApproved,
    approved_at: workspace.icpApproved ? new Date().toISOString() : null
  };
  const savedIcp = existingIcp
    ? resultData(await db.from("icps").update(icp).eq("id", existingIcp.id).eq("startup_id", startupId).select("id").single())
    : resultData(await db.from("icps").insert({ ...icp, startup_id: startupId }).select("id").single());

  const sourceProspects = allInitialProspects.map((p) => {
    const mapped = prospectToDb(p);
    return {
      ...mapped,
      id: p.id,
      hash: sha({ row: mapped.row, signals: mapped.signals, dm: mapped.dm }),
    };
  });
  const createdProspects = resultData(await db.from("prospects").insert(sourceProspects.map(({ row, id, hash }, index) => ({
    ...row,
    startup_id: startupId,
    icp_id: savedIcp.id,
    client_ref: String(id),
    sync_hash: hash,
    sort_order: index
  }))).select("id,client_ref"));
  const prospectIdByRef = new Map(createdProspects.map((row) => [row.client_ref, row.id]));

  const signalRows = [];
  const decisionMakerRows = [];
  for (const item of sourceProspects) {
    const prospectId = prospectIdByRef.get(String(item.id));
    for (const signal of item.signals) signalRows.push({ ...signal, startup_id: startupId, prospect_id: prospectId });
    if (item.dm) decisionMakerRows.push({ ...item.dm, startup_id: startupId, prospect_id: prospectId });
  }
  if (signalRows.length) resultData(await db.from("prospect_signals").insert(signalRows));
  if (decisionMakerRows.length) resultData(await db.from("decision_makers").insert(decisionMakerRows));

  resultData(await db.from("activities").insert(initialActivities.map((item) => ({
    startup_id: startupId,
    user_id: userId,
    title: item.title,
    detail: item.detail,
    kind: item.kind,
    client_ref: String(item.id)
  }))));

  return { seeded: true, prospects: createdProspects.length, outreach: 0, activities: initialActivities.length };
}
