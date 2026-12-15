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
export const saveStartup = payload => api('/startup',{method:'PATCH',body:JSON.stringify(payload)});
