import {LEGAL_DOCUMENTS} from '../../legalDocuments.js';
export function registrationPayload({name,email,password,openedAt,readDocs,consents},now=Date.now()) {
  name=name.trim(); email=email.trim().toLowerCase();
  if(!name||name.length>100||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8||new TextEncoder().encode(password).length>72) throw Error('Invalid registration details');
  const legalConsents=LEGAL_DOCUMENTS.map(doc=>{
    const times=[openedAt?.[doc.id],readDocs?.[doc.id],consents?.[doc.id]?.acceptedAt];
    const parsed=times.map(t=>typeof t==='string'&&/^\d{4}-\d{2}-\d{2}T.*Z$/.test(t)?Date.parse(t):NaN);
    if(parsed.some(t=>!Number.isFinite(t))||parsed[0]>parsed[1]||parsed[1]>parsed[2]||parsed[2]>now+60000) throw Error('Read and accept all four current agreements');
    return {documentId:doc.id,documentTitle:doc.title,version:doc.version,sha256:doc.sha256,openedAt:times[0],readAt:times[1],accepted:true,acceptedAt:times[2]};
  });
  return {name,email,password,legalConsents};
}
export async function registerFounder(register,input){
  const result=await register(registrationPayload(input));
  if(typeof result?.navigation?.onboardingComplete!=='boolean')throw Error('Session unavailable');
  return result.navigation.onboardingComplete?'/dashboard':'/onboarding';
}
