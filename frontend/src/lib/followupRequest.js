// Store only a request UUID under the digest of the exact Founder operation.
export async function generateFollowup(row,stage,submit,storage=sessionStorage) {
 const {workspace,founder}=row.generationScope??{};
 if(!workspace||!founder||!row.id||row.stage!==stage||row.revision_id===undefined||row.generation_epoch==null)
   throw Error('Refresh the follow-up queue.');
 const identity=[workspace,founder,row.id,stage,row.revision_id,row.generation_epoch];
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(identity)));
 const key='bluecode:followup:'+Array.from(new Uint8Array(digest)).join('.');
 const requestId=storage.getItem(key)||crypto.randomUUID();
 storage.setItem(key,requestId);
 const complete=()=>{if(storage.getItem(key)===requestId)storage.removeItem(key);};
 try{
   const result=await submit({action:'generate',stage,revisionId:row.revision_id,requestId});
   if(result?.action!=='generate')throw Error('Unconfirmed draft. Retry this request.');
   complete();
 }catch(error){
   if(['FOLLOWUP_FAILED','FOLLOWUP_INVALIDATED'].includes(error.code))complete();
   throw error;
 }
}
