import {api} from '../../shared/api/client.js';
import {liveApiEnabled} from '../../config/passive.js';
import {fitOffering,validPhone} from '../../shared/validation/profileFields.js';
import {bookingPayload} from '../onboarding/booking-api.js';
const companyKeys=['companyName','industry','customIndustry','companySize','country','businessAddress','website','product','problemSolved','geography','portfolioUrl','portfolioLinkName'];
const accountKeys=['name','designation','mobileNumber','contactEmail'];
const diff=(before,after,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(after,k)&&after[k]!==before?.[k]).map(k=>[k,after[k]]));
export function settingsPayload(base,company,user,link,preferences){
 if(!base?.startup||!base?.account)throw Error('Settings must be loaded first.');
 if(!user.name?.trim()||!company.companyName?.trim()||!validPhone(user.mobileNumber,company.country))throw Error('Check required profile fields.');
 if(company.industry==='Other'&&!company.customIndustry?.trim())throw Error('Specify your industry.');
 const startup=diff(base.startup,company,companyKeys);
 if('product' in startup||'problemSolved' in startup){const {error}=fitOffering(company);if(error)throw Error(error);}
 if(link!==base.bookingUrl)startup.bookingUrl=bookingPayload(link).startup.bookingUrl;
 const notificationPreferences=diff(base.notificationPreferences,preferences,['campaignCompletion','subscriptionReminders']);
 if(Object.values(notificationPreferences).some(v=>typeof v!=='boolean'))throw Error('Invalid notification preference.');
 return {startup,account:diff(base.account,user,accountKeys),notificationPreferences};
}
export async function saveSettings(payload){
 if(!liveApiEnabled)throw Error('Settings writes are disabled in passive mode.');
 if(!Object.values(payload).some(v=>Object.keys(v).length))return;
 const result=await api('/settings',{method:'PATCH',body:JSON.stringify(payload)});
 if(result?.saved!==true)throw Error('Settings save was not confirmed.');
}
