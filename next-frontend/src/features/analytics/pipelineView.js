const stages=['Ready to contact','Contacted','Interested','Booking link sent','Meeting booked','Not interested'];
const count=value=>Number.isSafeInteger(value)&&value>=0?value:'Unavailable';
export function livePipelineMetrics(summary){
  return {positiveReplies:count(summary?.positiveReplies),bookingLinksSent:count(summary?.bookingLinksSent),
    meetingsBooked:'Unavailable',followUpsNeeded:count(summary?.followUpsNeeded),
    stages:Object.fromEntries(stages.map(stage=>[stage,stage==='Meeting booked'?'Unavailable':count(summary?.stages?.[stage])]))};
}
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function pipelinePage(data){
 const rows=data?.data,total=data?.pagination?.total;
 return Array.isArray(rows)&&Number.isSafeInteger(total)&&total>=rows.length&&rows.every(r=>uuid(r?.id))&&new Set(rows.map(r=>r.id.toLowerCase())).size===rows.length;
}
export function pipelineFilter(value){return ['all','contacted','positive','booking','followup'].includes(value)?value:'all';}
export function livePipelineRow(input){
 const row=input??{};
 const stopped=row.stage==='Not interested'||row.intent==='negative'||['not interested','rejected','do not contact'].includes(String(row.status??'').trim().toLowerCase());
 const stage=stopped?'Not interested':stages.includes(row.stage)&&row.stage!=='Meeting booked'&&row.meetingBooked!==true?row.stage:'Unavailable';
 const intentLabel=['positive','negative','neutral'].includes(row.intent)?row.intent[0].toUpperCase()+row.intent.slice(1):'';
 let nextAction={label:'Review status',to:null};
 const review=uuid(row.id)?`/outreach?prospectId=${encodeURIComponent(row.id)}&review=1`:null;
 if(stopped)nextAction={label:'Outreach stopped',to:null};
 else if(stage==='Booking link sent')nextAction={label:'Check booking status',to:'/follow-ups'};
 else if(stage==='Interested'&&row.intent==='positive')nextAction={label:'Review positive reply',to:review};
 else if(stage==='Contacted')nextAction=row.intent==='neutral'||row.intent==='positive'?{label:'Review reply',to:review}:row.followUpDue===true?{label:'Review follow-up',to:'/follow-ups'}:{label:'Check reply status',to:'/follow-ups'};
 else if(stage==='Ready to contact'&&!row.intent&&row.bookingLinkSent!==true&&row.followUpDue!==true)nextAction={label:'Review outreach',to:review};
 return {...row,company:typeof row.company==='string'?row.company:'',pipelineStage:stage,intentLabel,nextAction};
}
