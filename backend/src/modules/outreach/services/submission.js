import {randomUUID} from 'node:crypto';
import {db} from '../../../infrastructure/database/supabase.js';
import {ok,HttpError,findOwned} from '../../../shared/helpers.js';
import {requireGmail,requireTestRecipient,gmailDirectCost,gmail} from '../../../infrastructure/providers/gmail/client.js';
import {session} from './delivery.js';
import {compose} from './message.js';

export const development=()=>['test','development'].includes(process.env.NODE_ENV??'development');
export async function revision(user,action,payload){
 if(action==='enqueue' && process.env.BC_LIVE_PROVIDERS==='1'){
  const draft=await findOwned('outreach_draft_revisions',payload.revisionId,user.startupId,'id,recipient');
  requireTestRecipient(draft.recipient);
 }
 const result=await db.rpc('outreach_revision',{sid:user.startupId,actor:user.id,action,payload:{
  ...payload,development:development(),...(action==='enqueue'?{estimate:gmailDirectCost()}:{})
 }});
 if(result.error||!result.data?.revisionId)throw new HttpError(409,'Refresh the draft and check approval, eligibility, mailbox and remaining allowance.');
 return result.data;
}

export async function submit(user,draft,reply=null){
 requireGmail();
 requireTestRecipient(draft.recipient);
 const sid=user.startupId,actor=user.id,cost=gmailDirectCost();
 const {sender,access,cipher}=await session(sid);
 const claim=reply?.requestId??randomUUID(),token=randomUUID();
 const {recipient,subject,body}=draft;
 if(reply&&(sender!==reply.parent.sender||!reply.parent.thread_id||!/^<[^<>\s]+>$/.test(reply.header)))
  throw new HttpError(409,'Original mailbox and thread required.');
 const base=process.env.PUBLIC_TRACKING_URL?.replace(/\/+$/,'');
 const message=compose({sender,recipient,subject,body,id:claim,token,replyTo:reply?.header,trackingBase:base?base+'/api/mail/track':null});
 const follow=reply?.sequence;
 const rpc=(action,details)=>db.rpc(follow?'followup_dispatch':reply?'conversation_dispatch':'outreach_dispatch',{
  sid,actor,...(follow?{seq:follow.id}:reply?{mid:claim}:{rid:draft.id}),action,payload:{claim,...details}
 });
 const result=await rpc('claim',{token,links:message.links,sender,cipher,development:development(),...(reply?{
  lease:follow?.lease_id,revision:follow?.send_revision,thread:reply.parent.thread_id,
  parent:reply.parent.id,recipient,subject,body,header:reply.header,eventKey:reply.eventKey,confirm:reply.confirm,estimate:cost
 }:{})});
 if(result.error||result.data!=='claimed')throw new HttpError(409,'Dispatch blocked. Check submission history.');
 let receipt,action='uncertain',details={};
 try{
  receipt=await gmail(access,'messages/send',{raw:message.raw,...(reply?{threadId:reply.parent.thread_id}:{})});
  if(typeof receipt?.id==='string'&&receipt.id.trim()&&typeof receipt.threadId==='string'&&receipt.threadId.trim()&&(!reply||receipt.threadId===reply.parent.thread_id)){
   action='confirmed';details={gmail_id:receipt.id,thread_id:receipt.threadId,cost};
  }
 }catch(error){
  if([400,401,403,404,429].includes(error.providerStatus)){
   action='failed';details={proof:'provider_rejection',cost};
  }
 }
 const saved=await rpc(action,details);
 if(saved.error||!['settled','duplicate'].includes(saved.data)||action==='uncertain')
  throw new HttpError(502,'Submission uncertain. Reconcile Gmail Sent before further delivery.');
 if(action==='failed'){
  const error=new HttpError(502,'Gmail rejected the submission.');
  error.providerRejected=true; // only after durable failed settlement
  throw error;
 }
 return findOwned('mail_messages',claim,sid,'id,submission,accepted_at');
}

export async function deliverQueued(user,id){
 const draft=await findOwned('outreach_draft_revisions',id,user.startupId,'id,recipient,subject,body,approved_by');
 if(draft.approved_by!==user.id)throw new HttpError(409,'Approval required.');
 return submit(user,draft);
}
export async function conversation(user,parentId,input){
 const parent=await findOwned('mail_messages',parentId,user.startupId);
 const incoming=ok(await db.from('mail_observations').select('reply_header')
  .eq('message_id',parent.id).eq('kind','REPLIED').eq('event_key',input.eventKey).maybeSingle());
 if(!incoming)throw new HttpError(404,'Reply not found.');
 return submit(user,{recipient:parent.recipient,subject:/^re:/i.test(parent.subject)?parent.subject:'Re: '+parent.subject,
  body:input.body},{...input,parent,header:incoming.reply_header});
}
