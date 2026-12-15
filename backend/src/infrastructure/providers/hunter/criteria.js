// Provider projection only. The approved ICP and the accounting snapshot stay verbatim.
const bands=['1-10','11-50','51-200','201-500','501-1000','1001-5000','5001-10000','10001+'];
const types=new Set(['educational','educational institution','government agency','non profit','partnership',
  'privately held','public company','self employed','self owned','sole proprietorship']);
const text=value=>typeof value==='string'&&value.isWellFormed()&&!value.includes('\0')?value.trim():'';
const key=value=>text(value).toLowerCase().replace(/\s+/g,' ');
const list=values=>Array.isArray(values)&&values.length&&values.every(v=>text(v));

const guidance={
  geography:'Use a single country name or two-letter country code, such as India or IN.',
  company_size:'Use complete employee bands such as 11–50, 51–200. Partial or ambiguous ranges cannot be searched.',
  industries:'Choose 1–10 valid Hunter industries. Technology and IT Services are supported aliases.',
  roles:'Select at least one named decision-maker role.',
  target_company_types:'Use one supported legal company type such as privately held, or describe your target companies in a sentence for qualification.',
  exclusions:'Free-text exclusions cannot be reliably enforced. Review exclusions before approving a searchable ICP.'
};
function invalid(field){
  const error=new Error('UNMAPPED_CRITERIA: '+field);
  error.code='UNSUPPORTED_'+field.toUpperCase();
  error.field=field;
  error.guidance=guidance[field];
  throw error;
}

const countries=new Map();
const names=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
for(let i=0;i<676;i++){
  const code=String.fromCharCode(65+Math.floor(i/26),65+i%26);
  const name=names.of(code);
  if(name&&!['EU','EZ','UN','ZZ','XA','XB','XK','AC','CP','DG','EA','IC','QO','TA'].includes(code)
      &&new Intl.Locale('en-'+code).region===code){
    countries.set(key(name),code);
    countries.set(key(code),code);
  }
}
export const country=value=>countries.get(key(value));

const bandSeparator=value=>value.replace(/\s*[-‐‑‒–—−]\s*/g,'-');
// Normalize new observations before both scorers see them. Unlike a search filter,
// evidence must never expand a combined range or infer a band from a partial one.
export function normalizeObservedBand(value){
  if(value==null)return value;
  const band=bandSeparator(value);
  return bands.includes(band)?band:value;
}

export function headcounts(value){
  const selected=new Set();
  for(const part of key(value).split(/\s*(?:[,;]|\band\b|\bor\b)\s*/)){
    const range=bandSeparator(part.replace(/\s+employees?$/,''));
    if(bands.includes(range)){selected.add(range);continue;}
    // Only combine contiguous whole bands. Never round outwards to include more companies.
    const match=/^(\d+)-(\d+)$/.exec(range);
    const first=match?bands.findIndex(b=>b.startsWith(match[1]+'-')):-1;
    const last=match?bands.findIndex(b=>b.endsWith('-'+match[2])):-1;
    if(first<0||last<first)invalid('company_size');
    for(const band of bands.slice(first,last+1))selected.add(band);
  }
  return [...selected];
}

function legalType(value){
  const label=key(value).replace(/[-‐‑–]/g,' ').replace(/^nonprofit$/,'non profit');
  return types.has(label)?label:null;
}

// A descriptive restriction is never a legal classification or evidence of buying intent.
// Short unknown labels and mixed legal-type lists must be clarified, not guessed.
export function companyTarget(value){
  if(value==null||typeof value==='string'&&!value.trim())return {};
  const legal=legalType(value);
  if(legal)return {legal};
  const description=text(value);
  if(!description || description.split(/\s+/).length<4 ||
     description.split(/[,;|/]|\b(?:and|or)\b/i).some(part=>legalType(part)))invalid('target_company_types');
  return {description};
}

export function projectCriteria(icp,mapIndustries=values=>values){
  if(!list(icp?.industries)||icp.industries.length>10)invalid('industries');
  if(!list(icp.roles))invalid('roles');
  if(icp.exclusions!=null&&(typeof icp.exclusions!=='string'||icp.exclusions.trim()))invalid('exclusions');
  const code=country(icp.geography);
  if(!code)invalid('geography');
  const headcount=headcounts(icp.company_size);
  const {legal,description}=companyTarget(icp.target_company_types);
  let include;
  try{include=mapIndustries(icp.industries);}
  catch(error){if(error.message==='UNSUPPORTED_INDUSTRY')invalid('industries');throw error;}
  return {
    filters:{industry:{include},headquarters_location:{include:[{country:code}]},headcount,
      ...(legal?{company_type:{include:[legal]}}:{})},
    qualificationDescription:description??null
  };
}
export const filters=(icp,mapper)=>projectCriteria(icp,mapper).filters;

// Schema 42 stores one exact label per size/type. It cannot prove narrative intent or
// recompute a partial string match against a multi-band label. Do not award a score.
export function qualificationHold(snapshot){
  const target=snapshot?.criteria?.type?.[0];
  if(target&&!legalType(target))return 'Insufficient evidence to verify the mandatory target company description.';
  const size=snapshot?.criteria?.size?.[0];
  if(size&&!bands.includes(size))return 'Insufficient evidence for exact employee-range scoring against this approved revision.';
  return null;
}
// Schema 42 requires a nonempty exact type and one canonical employee band.
export function projectFitCriteria(icp, mapper) {
  const projected=projectCriteria(icp,mapper);
  if(!bands.includes(icp.company_size)) {
    const error=new Error('UNSUPPORTED_COMPANY_SIZE');
    Object.assign(error,{code:error.message,field:'company_size',guidance:'Select one exact employee band, such as 11-50.'});
    throw error;
  }
  if(!types.has(icp.target_company_types)) {
    const error=new Error('UNSUPPORTED_TARGET_COMPANY_TYPES');
    Object.assign(error,{code:error.message,field:'target_company_types',guidance:'Select one supported legal company type. Narrative requirements are not supported by the current fit engine.'});
    throw error;
  }
  return projected;
}
