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
