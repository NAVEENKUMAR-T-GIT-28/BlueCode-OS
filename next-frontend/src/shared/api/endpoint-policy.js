import {authorizeSettings} from "../../features/settings/mutation-policy.mjs";
import {authorize as authorizeFollowup} from "../../features/follow-ups/mutation-policy.mjs";
import {authorizeRevisionBody} from "../../features/outreach/revision-policy.mjs";
// Explicit fixture integration boundary; server authorization remains mandatory.
const reads = new Set(['/auth/me','/dashboard','/startup','/settings','/icp','/icp/profiles','/prospects','/leads','/decision-makers','/pipeline','/reports','/next-best-action','/subscriptions/current','/subscriptions/plans','/subscriptions/history','/subscriptions/usage','/ready','/mail/auth/status','/outreach','/follow-ups','/follow-ups/automation/status']);
const authPosts = new Set(['/auth/login','/auth/logout','/auth/register']);
const uuid = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const detail = new RegExp(`^/(?:prospects/${uuid}(?:/(?:intelligence|company-evidence|decision-makers))?|prospects/discovery-jobs/${uuid}|outreach/${uuid}|leads/${uuid}|follow-ups/${uuid})$`);
export function assertEndpoint(path, method='GET',body) {
  if(typeof path!=='string'||!/^\/(?!\/)/.test(path)||/[\\#\s]/.test(path)) throw Error('Invalid API path');
  const [pathname]=path.split('?');
  if(/%|\/\.{1,2}(?:\/|$)/.test(pathname)) throw Error('Invalid API path');
  const verb=typeof method==='string'?method.toUpperCase():'';
  if(verb==='PATCH'&&path==='/settings'&&body!==undefined){if(!authorizeSettings(body))throw Error('Empty settings update');return;}
  if(verb==='POST'&&path==='/outreach/revisions'&&body!==undefined){authorizeRevisionBody(body);return;}
  if(verb==='PATCH'&&new RegExp(`^/follow-ups/${uuid}$`).test(path)&&body!==undefined){authorizeFollowup(body);return;}
  if(verb==='PUT'&&new RegExp(`^/prospects/${uuid}/company-evidence$`).test(path)) return;
  if(verb==='PATCH'&&new RegExp(`^/decision-makers/${uuid}$`).test(path)) return;
  if(verb==='GET'&&(reads.has(pathname)||detail.test(pathname))) return;
  if(verb==='PUT'&&(path==='/icp'||new RegExp(`^/icp/profiles/${uuid}$`).test(path))) return;
  if(verb==='POST'&&(['/icp/approve','/icp/profiles'].includes(path)||new RegExp(`^/icp/profiles/${uuid}/approve$`).test(path))) return;
  if(verb==='PATCH'&&path==='/startup?view=founder') return;
  if(verb==='POST'&&['/subscriptions/claim-trial','/onboarding/dismiss-trial'].includes(path)) return;
  if(verb==='POST'&&path==='/subscriptions/cancel'&&body==='{}') return;
  if(verb==='POST'&&path==='/onboarding/complete') return;
  if(verb==='POST'&&authPosts.has(pathname)&&path===pathname) return;
  throw Error('Integration endpoint not authorized');
}
