// Every owned profile is browsable. Only its exact approved revision is searchable.
export function canSearch(profile) {
  return Boolean(profile?.is_approved && profile.approved_at && profile.approved_at === profile.updated_at);
}

export function discoveryProfiles(items = []) {
  return items.map(profile => ({
    id: profile.id,
    label: canSearch(profile) ? profile.name : profile.name + ' (read only)',
    searchable: canSearch(profile)
  }));
}

// Schema 42 stores the accounting ceiling, which can exceed a local provider grant.
export function searchQuantity(job,limit){
  const capped=Number.isSafeInteger(limit)&&limit>0&&job.effectiveCount>limit&&job.discovered<=limit;
  return {maximum:capped?limit:job.effectiveCount,capped};
}

// Only the Founder click may retire a pre-dispatch mapping failure. Never retry
// a job that has provider work or whose outcome needs reconciliation.
export function mappingPause(job,profile){
  return Boolean(job?.jobId && job.status==='paused' && job.reason==='UNMAPPED_CRITERIA' &&
    job.icpId===profile?.id && job.revision===profile.approved_at &&
    [job.discovered,job.evaluated,job.qualified,job.searched].every(n=>n===0));
}

export async function retireMappingPause(job,profile,read,cancel){
  if(!mappingPause(job,profile))return;
  const current=await read(job.jobId);
  if(current?.jobId!==job.jobId||!mappingPause(current,profile))
    throw Error('Search status changed. Refresh before starting a new search.');
  const result=await cancel(job.jobId);
  if(result?.jobId!==job.jobId||result.status!=='cancelled')
    throw Error('Cancellation was not confirmed. Refresh to check progress.');
}

// A reload can lose the POST acknowledgement. Only an explicit click calls
// this helper. Retain the request UUID, never the criteria or provider data.
export async function submitSearch(account,profile,batchSize,submit,storage=sessionStorage){
  if(!account?.id||!account.startupId||!profile?.id||!canSearch(profile)||![10,25,50,100].includes(batchSize))
    throw Error('Select an approved ICP and search quantity.');
  const identity=[account.startupId,account.id,profile.id,profile.approved_at,batchSize];
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(identity)));
  const key='bluecode:discovery:'+Array.from(new Uint8Array(bytes)).join('.');
  const uuid=storage.getItem(key)||crypto.randomUUID();
  const idempotencyKey=batchSize===10?uuid.slice(0,14)+'8'+uuid.slice(15):uuid;
  storage.setItem(key,idempotencyKey);
  const job=await submit({icpId:profile.id,requestedCount:batchSize,idempotencyKey});
  if(!job?.jobId||job.icpId!==profile.id||job.requestedCount!==(batchSize===10?25:batchSize))
    throw Error('Search status is unconfirmed. Refresh to check progress.');
  if(storage.getItem(key)===idempotencyKey) storage.removeItem(key);
  return {...job,searchLimit:batchSize};
}

// Report only saved observations. Search filters do not establish company facts.
export function companyFitFields(row) {
  const labels = {industry:'Industry', location:'Location', company_size:'Employee range',
    company_type:'Company type', description:'Company description'};
  return Object.entries(labels).map(([key,label]) => ({
    label, value: String(row[key] ?? '').trim() || null
  }));
}

// Read projections use the same server paging contract; no discovery POST.
export function resultPath({view,id,companyId,icpId,q='',page=1}) {
  if (!['prospects','history','leads','decision-makers'].includes(view)) throw Error('Unknown results view');
  if (view==='history'&&!id) throw Error('Missing prospect ID');
  const query=new URLSearchParams({q,page,limit:25,...(icpId?{icpId}:{})});
  const base=view==='history'?`/prospects/${encodeURIComponent(id)}/intelligence`:
    view==='decision-makers'&&companyId?`/prospects/${encodeURIComponent(companyId)}/decision-makers`:`/${view}`;
  return `${base}?${query}`;
}
export function canChoosePrimary(row,contact){
  return Boolean(row?.current_revision===true && row.evaluation_id && contact?.id && !contact.primary && row.contacts?.some(item=>item.id===contact.id&&!item.primary));
}
export function canPrepareOutreach(row,contact){
  return Boolean(row?.current_revision===true && row.id && row.icp_id && row.evaluation_id && contact?.id && contact.email && row.contacts?.some(item=>item.id===contact.id&&item.email===contact.email));
}
export async function choosePrimary(row,contact,write){
  if(!canChoosePrimary(row,contact)) throw Error('Select a current eligible contact');
  const result=await write('/decision-makers/'+encodeURIComponent(contact.id),'PATCH',{primary:true,evaluationId:row.evaluation_id});
  if(result?.primary!==true) throw Error('Primary contact update not confirmed');
  return result;
}
// Static export cannot generate arbitrary prospect UUID routes at build time.
export function qualificationHref(id,icpId){
  if(typeof id!=='string'||!id.trim())return null;
  return '/prospects?'+new URLSearchParams({prospectId:id,...(icpId?{icpId}:{})});
}
