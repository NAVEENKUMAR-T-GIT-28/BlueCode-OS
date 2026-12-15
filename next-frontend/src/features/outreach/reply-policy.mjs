// Only persisted incoming observations can authorize a manual reply target.
export function replyEvents(message,eventKey){
 return Boolean(message?.id && message.thread_id && message.recipient && message.submission==='SUBMITTED' && typeof eventKey==='string' && eventKey.length>0 && eventKey.length<=200 && message.mail_observations?.some(o=>o.kind==='REPLIED' && o.event_key===eventKey));
}
export function replyPayload({message,eventKey,body,requestId,deliveryBlocked,connected,dirty}){
 if(deliveryBlocked!==false || connected!==true || dirty!==false || !replyEvents(message,eventKey)) throw Error('Reply is locked or target is unconfirmed');
 const text=typeof body==='string'?body.trim():'';
 if(!text || text.length>10000 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) throw Error('Invalid reply content or request identity');
 return {action:'reply',confirm:true,eventKey,body:text,requestId};
}
