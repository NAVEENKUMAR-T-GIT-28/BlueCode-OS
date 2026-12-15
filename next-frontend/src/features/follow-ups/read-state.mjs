export function followupPage(data){
 if(!Array.isArray(data?.followUps)||!Number.isSafeInteger(data.total)||data.total<0||data.followUps.length>20||data.followUps.length>data.total)return null;
 const ids=new Set();
 for(const row of data.followUps){if(!row?.id||ids.has(row.id)||!row.outreach_id||!row.outreach?.prospects||typeof row.original?.recipient!=='string'||!row.original.recipient)return null;ids.add(row.id);}
 return {rows:data.followUps,total:data.total};
}
export function automationStatus(data){return typeof data?.enabled==='boolean'&&Array.isArray(data.delays)&&data.delays.length===2&&data.delays.every(n=>Number.isSafeInteger(n)&&n>0)?data:null;}
export function activeStage(row,stage){
 const prospect=row.outreach?.prospects||{};
 return ['new','waiting','due','paused'].includes(row.status)&&Number(row.stage)===stage&&!row.outreach?.replyIntent&&!row.outreach?.outreach_replies?.length&&!prospect.meetingBooked&&!prospect.meetingBookedAt&&!/meeting booked|unsubscribed|hard bounce|not interested|replied/i.test(prospect.status||'')&&!/replied|unsubscribed|hard bounce|not interested|meeting booked/i.test(row.outreach?.status||'')&&!(stage===1?row.first_sent_at:row.second_sent_at);
}
