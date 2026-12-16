import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import config from '../next.config.mjs';
import {liveApiEnabled} from '../src/config/passive.js';
import {API_BASE,PREVIEW_PORT,FOUNDER_PORT} from '../src/config/ports.js';
export const routes = ['/', '/about','/contact','/dashboard','/decision-makers','/email-outreach-authorisation','/follow-ups','/icp-builder','/icp-review','/leads','/login','/oauth/gmail/callback','/next-best-action','/onboarding','/onboarding/booking','/onboarding/icp','/onboarding/icp-review','/outreach','/pipeline','/plans-pricing','/platform-terms','/privacy-policy','/prospects','/reports','/settings','/subscription-policy'];
export function validateConfig(c,enabled,base,preview,founder){
 if(enabled!==false || base!=='http://127.0.0.1:4000/api' || preview!==5172 || founder!==5173) throw Error('Passive release or port standard violated');
 if(c.output!=='export'||c.rewrites||c.redirects||c.headers) throw Error('Unexpected static export configuration');
}
export function verifyExport(root){
 for(const route of routes){const name=route==='/'?'index':route.slice(1);const candidates=[resolve(root,name+'.html'),resolve(root,name,'index.html')];if(!candidates.some(p=>existsSync(p)&&readFileSync(p,'utf8').includes('<html')))throw Error('Missing HTML export: '+route);}
}
export async function verifyRelease(root){
 validateConfig(config,liveApiEnabled,API_BASE,PREVIEW_PORT,FOUNDER_PORT);
 verifyExport(root);
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 await verifyRelease(fileURLToPath(new URL('../out',import.meta.url)));
 console.log('Passive release checks passed: '+routes.length+' exported routes.');
}
