export function outreachPage(data){
 const valid=Array.isArray(data?.outreach)&&Number.isSafeInteger(data.total)&&data.total>=0;
 return valid?{valid,outreach:data.outreach,total:data.total}:{valid:false,outreach:[],total:null};
}
export function outreachRecord(data,id){return id&&data?.outreach?.id===id?data.outreach:null;}
