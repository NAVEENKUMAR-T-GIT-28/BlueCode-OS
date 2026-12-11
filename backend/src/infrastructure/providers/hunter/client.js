import { db } from "../../database/supabase.js";
import { ok } from "../../../shared/helpers.js";
import { HttpError } from "../../../core/errors/HttpError.js";

export const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
export const hunterConfigured = () => !!process.env.HUNTER_API_KEY?.trim() && !/^\.+$/.test(process.env.HUNTER_API_KEY.trim());

export const hunterLocked = () => process.env.Hunter_Lock_Key?.trim().toLowerCase() !== "false";
export function requireHunterAccess() {
  if (hunterLocked()) throw new HttpError(423, "Hunter searches are locked.", undefined, "HUNTER_LOCKED");
  if (!hunterConfigured()) throw new HttpError(503, "Set the backend Hunter API key to enable search.");
}

export async function requestHunter(sid, path, params, body) {
  requireHunterAccess();
  const url = new URL("https://api.hunter.io/v2/" + path);
  url.search = new URLSearchParams(params);
  const attempt = ok(await db.from("hunter_requests").insert({startup_id:sid,operation:path}).select("id").single());
  async function finish(status,credits=null) {
    const result=await db.from("hunter_requests").update({http_status:status,reported_credits:credits})
      .eq("id",attempt.id).eq("startup_id",sid).select('id').single();
    if (result.error) throw new HttpError(502,"Hunter accounting requires reconciliation. Check the recorded attempt before repeating the search.");
  }
  let response;
  try {
    response = await fetch(url, {
      method: body ? "POST" : "GET", redirect: "error",
      headers: { "X-API-Key": process.env.HUNTER_API_KEY.trim(), "Content-Type": "application/json" },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000)
    });
  } catch { await finish(0); throw new HttpError(503, "Hunter did not respond. Check the attempt before repeating the search."); }
  if (!response.ok) {
    const rejected = await response.json().catch(()=>null);
    await finish(response.status,Number.isFinite(rejected?.meta?.credits_used)?rejected.meta.credits_used:null);
    const messages = { 401: "Hunter credentials require attention.", 403: "Hunter plan does not permit this search.", 429: "Hunter request limit reached.", 451: "Hunter has removed this record." };
    throw new HttpError([429,451].includes(response.status) ? response.status : 502, messages[response.status] || "Hunter search failed.");
  }
  const json = await response.json().catch(() => null);
  await finish(response.status, Number.isFinite(json?.meta?.credits_used) ? json.meta.credits_used : null);
  if (!json?.data) throw new HttpError(502, "Unexpected Hunter response.");
  return json.data;
}
