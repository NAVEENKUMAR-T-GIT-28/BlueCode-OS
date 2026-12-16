// Persist only a existing request digest and request UUID. Never persist content.
export async function draftRequest(identity,storage=sessionStorage){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(identity)));
  const key='bluecode:draft:'+Array.from(new Uint8Array(bytes)).join('.');
  const id=storage.getItem(key)||crypto.randomUUID();
  storage.setItem(key,id);
  return {id,complete:()=>{if(storage.getItem(key)===id)storage.removeItem(key);}};
}

// A malformed or incomplete acknowledgement is not proof of completion.
export function terminalBatch(batch,count){
  if(!batch?.batchId||!Array.isArray(batch.items)||batch.items.length!==count)return false;
  if(!['completed','partial','failed'].includes(batch.status))return false;
  return batch.items.every(item=>item?.status==='draft'?Boolean(item.id&&item.revisionId):item?.status==='generation_failed');
}

// The server copies the exact revision approval timestamp onto the outreach row.
export function hasExactApproval(record,revision){
  return Boolean(record?.status==='approved' && revision?.id && revision.stage===0 &&
    revision.approved_at && record.approved_at===revision.approved_at);
}

// Navigation carries identifiers only. Revalidate the complete selection against
// the current role-filtered, tenant-scoped server projection before prefilling.
export function selectedRecipient(row,params){
 const contactId=params.get('contactId');
 if(!contactId || !row?.current_revision || row.status!=='qualified' ||
    row.id!==params.get('prospectId') || row.icp_id!==params.get('icpId') ||
    row.evaluation_id!==params.get('evaluationId') ||
    !row.contacts?.some(contact=>contact.id===contactId && contact.email))return null;
 return {evaluationId:row.evaluation_id,contactId};
}

// A prepared or restored contact authorizes only its exact qualified conversation.
export function matchesControlledRecipient(saved,contactId,address,evaluationId){
 return Boolean(contactId&&address&&evaluationId&&saved?.recipientId===contactId&&
   saved.address===address&&saved.status==='completed'&&saved.evaluation?.id===evaluationId&&saved.evaluation?.status==='qualified');
}
