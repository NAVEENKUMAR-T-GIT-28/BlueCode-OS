const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function instant(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(v))return NaN;
 const day=new Date(v.slice(0,10));
 if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==v.slice(0,10))return NaN;
 return Date.parse(v);
}
export function reportWindow(data) {
 const start=instant(data?.period?.from),end=instant(data?.period?.to);
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)return null;
 return {from:new Date(start).toISOString().slice(0,10),to:new Date(end).toISOString().slice(0,10)};
}
export function reportAvailable(data,type,now=Date.now()){
 if(!['pilot','monthly'].includes(type)||data?.eligibility?.[type==='pilot'?'pilotReportReady':'monthlyReportReady']!==true||!reportWindow(data)||!record(data.summary))return false;
 const start=instant(data.period.from),end=instant(data.period.to);
 return end<=now&&(type!=='pilot'||end-start===360*3600000);
}
export function reportStats(summary){return record(summary)?{...summary,requested:null,booked:null}:null;}
export function reportValue(value){return Number.isSafeInteger(value)&&value>=0?value:'Unavailable';}
export function reportRate(value){return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100?`${value}%`:'Unavailable';}
export function reportState(request,type){
 if(request?.enabled!==true)return 'passive';
 if(request.error)return 'error';
 if(request.isPending||request.isFetching)return 'loading';
 const data=request.data;
 if(!record(data)||typeof data.eligibility?.[type==='pilot'?'pilotReportReady':'monthlyReportReady']!=='boolean')return 'invalid';
 if(data.eligibility[type==='pilot'?'pilotReportReady':'monthlyReportReady']===false)return 'locked';
 return reportAvailable(data,type)?'ready':'invalid';
}
