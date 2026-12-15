import {api} from '../../shared/api/client.js';
import {fitOffering,validPhone} from '../../shared/validation/profileFields.js';
export function startupPayload(form) {
  if (!form.founderName?.trim() || !form.companyName?.trim()) throw Error('Name and company are required.');
  if (form.industry==='Other' && !form.customIndustry?.trim()) throw Error('Specify your industry.');
  if (!validPhone(form.mobileNumber,form.country)) throw Error('Enter a valid mobile number.');
  const {error}=fitOffering(form); if(error) throw Error(error);
  const startup=Object.fromEntries(['companyName','industry','customIndustry','companySize','country','businessAddress','website','product','problemSolved'].map(key=>[key,(form[key]??'').trim()]));
  return {startup:{...startup,setupComplete:true},account:{name:form.founderName.trim(),designation:form.designation??'',mobileNumber:form.mobileNumber??'',contactEmail:form.contactEmail??''}};
}
export const startupPath='/startup?view=founder';
export function validatedStartupPayload(form) {
  const p=startupPayload(form);
  const limits={companyName:200,industry:200,customIndustry:200,companySize:100,country:100,businessAddress:1000,website:2048,product:1000,problemSolved:2000};
  for(const [key,max] of Object.entries(limits))if(p.startup[key].length>max)throw Error('Startup field too long');
  for(const [key,max] of Object.entries({name:100,designation:160,mobileNumber:40,contactEmail:254})){
    if(typeof p.account[key]!=='string'||p.account[key].trim().length>max)throw Error('Account field invalid');
    p.account[key]=p.account[key].trim();
  }
  if(p.account.mobileNumber&&!/^\+[1-9]\d{0,2} \d{6,14}$/.test(p.account.mobileNumber))throw Error('Invalid international mobile number');
  if(p.account.contactEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.account.contactEmail))throw Error('Invalid contact email');
  if(p.startup.website){const u=new URL(p.startup.website);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Invalid website');}
  return p;
}
export const saveStartup = payload => api('/startup',{method:'PATCH',body:JSON.stringify(payload)});
