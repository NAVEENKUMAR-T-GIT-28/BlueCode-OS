import {db} from '../../../infrastructure/database/supabase.js';
import {gmail} from '../../../infrastructure/providers/gmail/client.js';
import {session} from './delivery.js';
import {ok,HttpError} from '../../../shared/helpers.js';

function address(value){
 return (value?.match(/<([^<>]+)>$/)?.[1]??value??'').trim().toLowerCase();
}
export function matchesReceipt(row,message){
 const headers=message?.payload?.headers;
 if(!Array.isArray(headers)||headers.some(h=>typeof h?.name!=='string'||typeof h.value!=='string')||
  !Array.isArray(message?.labelIds)||typeof message.id!=='string'||typeof message.threadId!=='string')return false;
 const header=name=>{
  const all=headers.filter(h=>h.name.toLowerCase()===name);
  return all.length===1?all[0].value:null;
 };
 return Boolean(row.internet_message_id&&message?.id&&message.threadId&&message.labelIds?.includes('SENT')&&
  (!row.thread_id||row.thread_id===message.threadId)&&header('message-id')===row.internet_message_id&&
  address(header('from'))===row.sender.toLowerCase()&&address(header('to'))===row.recipient.toLowerCase()&&
  header('subject')===row.subject);
}

export async function receiptCost(user,key){
 const ledger=ok(await db.from('usage_events').select('reserved_cost').eq('startup_id',user.startupId)
  .eq('user_id',user.id).eq('operation_key',key).single());
 // Only the original verified zero-cost reservation establishes an exact cost.
 return /^0(?:\.0+)?$/.test(String(ledger.reserved_cost))?0:null;
}

export async function reconcile(user,row){
 const held=()=>new HttpError(409,'Submission remains uncertain. No email was sent by this check.');
 if(!row.internet_message_id||!row.request_key)throw held();
 const sid=user.startupId,actor=user.id;
 const {sender,access}=await session(sid);
 if(sender!==row.sender)throw held();
 const search=new URLSearchParams({q:'in:sent rfc822msgid:'+row.internet_message_id.slice(1,-1),maxResults:'2'});
 const results=await gmail(access,'messages?'+search);
 if(results?.nextPageToken||!Array.isArray(results?.messages)||results.messages.length!==1)throw held();
 const receiptId=results.messages[0]?.id;
 if(typeof receiptId!=='string'||!receiptId.trim())throw held();
 const receipt=await gmail(access,'messages/'+encodeURIComponent(receiptId)+'?format=metadata');
 if(receipt?.id!==receiptId||!matchesReceipt(row,receipt))throw held();
 const manual=row.request_key.startsWith('reply:'),follow=row.request_key.startsWith('followup:');
 const key=manual?row.request_key:'mail:'+row.draft_revision_id;
 const cost=await receiptCost(user,key);
 const identity=manual?{mid:row.id}:{rid:row.draft_revision_id};
 if(follow){
  delete identity.rid;
  identity.seq=ok(await db.from('followup_sequences').select('id').eq('startup_id',sid).eq('outreach_id',row.outreach_id).single()).id;
 }
 const result=ok(await db.rpc(manual?'conversation_dispatch':follow?'followup_dispatch':'outreach_dispatch',{
  sid,actor,...identity,action:'confirmed',payload:{claim:row.id,gmail_id:receipt.id,thread_id:receipt.threadId,
   cost}
 }));
 if(!['settled','duplicate'].includes(result))throw held();
 return {synced:true,message:{id:row.id,submission:'SUBMITTED'}};
}
