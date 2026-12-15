const stages=['Ready to contact','Contacted','Interested','Booking link sent','Meeting booked','Not interested'];
const count=value=>Number.isSafeInteger(value)&&value>=0?value:'Unavailable';
export function livePipelineMetrics(summary){
  return {positiveReplies:count(summary?.positiveReplies),bookingLinksSent:count(summary?.bookingLinksSent),
    meetingsBooked:'Unavailable',followUpsNeeded:count(summary?.followUpsNeeded),
    stages:Object.fromEntries(stages.map(stage=>[stage,stage==='Meeting booked'?'Unavailable':count(summary?.stages?.[stage])]))};
}
export function livePipelineRow(row){
  const stage=stages.includes(row.stage)&&row.stage!=='Meeting booked'?row.stage:'Unavailable';
  const intentLabel=['positive','negative','neutral'].includes(row.intent)?row.intent[0].toUpperCase()+row.intent.slice(1):'';
  let nextAction={label:'Review status',to:null};
  if(stage==='Not interested')nextAction={label:'Outreach stopped',to:null};
  else if(stage==='Booking link sent')nextAction={label:'Check booking status',to:'/follow-ups'};
  else if(stage==='Interested'&&row.intent==='positive')nextAction={label:'Review positive reply',to:'/outreach'};
  else if(stage==='Contacted')nextAction=['neutral','unknown'].includes(row.intent)?{label:'Review reply',to:'/outreach'}:row.followUpDue===true?{label:'Review follow-up',to:'/follow-ups'}:{label:'Check reply status',to:'/follow-ups'};
  else if(stage==='Ready to contact')nextAction={label:'Prepare outreach',to:'/outreach'};
  return {...row,pipelineStage:stage,intentLabel,nextAction};
}
