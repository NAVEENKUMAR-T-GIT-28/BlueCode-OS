import {api} from '../../shared/api/client.js';
import {fitOffering} from '../../shared/validation/profileFields.js';
export const bands=['1-10','11-50','51-200','201-500','501-1000','1001-5000','5001-10000','10001+'];
export const types=['educational','educational institution','government agency','non profit','partnership','privately held','public company','self employed','self owned','sole proprietorship'];
export function criteriaPayload(form,startup){
 const text=(v,max)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)throw Error('Complete all required ICP criteria.');return v.trim();};
 const list=(v,max)=>{const items=[...new Set(v.map(x=>text(x,100).replace(/\s+/g,' ')))];if(!items.length||items.length>max)throw Error('Review industry and role selections.');return items;};
 const warning=fitOffering(startup).error;if(warning)throw Error(warning);
 if(!bands.includes(form.size)||!types.includes(form.targetCompanyTypes))throw Error('Select one employee band and legal company type.');
 return {name:text(form.name,100),industries:list(form.industries,10),roles:list(form.roles,30),geography:text(form.geography,200),company_size:form.size,pain_points:text(form.painPoints,2000),target_company_types:form.targetCompanyTypes,objective:'Book qualified discovery conversations',exclusions:form.exclusions??''};
}
function target(row){if(!row?.id||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id)||!row.updated_at)throw Error('Reload the selected profile.');return `/icp/profiles/${row.id}`;}
export function saveRequest(manage,row,criteria){return !manage?{path:'/icp',method:'PUT',body:criteria}:row?{path:target(row),method:'PUT',body:{criteria,updated_at:row.updated_at}}:{path:'/icp/profiles',method:'POST',body:criteria};}
export function approveRequest(manage,row){if(!row?.updated_at)throw Error('Reload the reviewed profile.');return {path:manage?target(row)+'/approve':'/icp/approve',method:'POST',body:{updated_at:row.updated_at}};}
export function execute({path,method,body}){return api(path,{method,body:JSON.stringify(body)});}
export function selectProfile(items,selected){return selected==='new'?null:selected?items.find(i=>i.id===selected)??null:items[0]??null;}

export function profileView(row){return row?{...row,size:row.company_size,painPoints:row.pain_points,targetCompanyTypes:row.target_company_types}:null;}
export function profileCapacity(current,plans){if(current?.active!==true)return null;const matches=plans.filter(p=>p.code===current.subscription?.plan_code);const n=matches.length===1?matches[0].max_icps:null;return Number.isSafeInteger(n)&&n>=0?n:null;}
