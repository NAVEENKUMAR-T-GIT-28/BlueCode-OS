const limits={startup:{companyName:200,industry:200,customIndustry:200,companySize:100,country:100,businessAddress:1000,website:2048,product:1000,problemSolved:2000,geography:200,portfolioUrl:2048,portfolioLinkName:200,bookingUrl:2048},account:{name:100,designation:160,mobileNumber:40,contactEmail:254},notificationPreferences:{campaignCompletion:0,subscriptionReminders:0}};
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function settingsRecord(v){return record(v)&&record(v.startup)&&record(v.account)&&record(v.notificationPreferences)&&typeof v.bookingUrl==='string';}
export function authorizeSettings(body){
 const p=typeof body==='string'?JSON.parse(body):body;
 if(!record(p)||Object.keys(p).length!==3)throw Error('Invalid settings payload');
 let count=0;
 for(const [group,fields] of Object.entries(limits)){
  if(!record(p[group]))throw Error('Invalid settings group');
  for(const [key,value] of Object.entries(p[group])){
   if(!Object.hasOwn(fields,key))throw Error('Invalid settings field');
   count++;
   if(group==='notificationPreferences'){if(typeof value!=='boolean')throw Error('Invalid preference');continue;}
   if(typeof value!=='string'||value.length>fields[key]||value.includes('\0'))throw Error('Invalid settings value');
   if(['name','companyName'].includes(key)&&!value.trim())throw Error('Required field');
   if(key==='contactEmail'&&value&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error('Invalid email');
   if(key==='mobileNumber'&&value&&(!/^\+[1-9]\d{0,2} \d{6,14}$/.test(value)||value.replace(/\D/g,'').length>15))throw Error('Invalid phone');
   if(['website','portfolioUrl','bookingUrl'].includes(key)&&(value||key==='bookingUrl')){const u=new URL(value);if(u.username||u.password||/\s/.test(value)||!(key==='bookingUrl'?u.protocol==='https:':['http:','https:'].includes(u.protocol)))throw Error('Invalid URL');}
  }
 }
 return count;
}
export function sameSettingsFields(base,fresh,p){
 if(!settingsRecord(base)||!settingsRecord(fresh))return false;
 return Object.keys(p).every(group=>Object.keys(p[group]).every(key=>key==='bookingUrl'?base.bookingUrl===fresh.bookingUrl:base[group][key]===fresh[group][key]));
}
