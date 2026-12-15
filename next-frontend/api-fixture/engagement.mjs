import {randomUUID} from 'node:crypto';
import {evidencePayload} from '../src/features/discovery/evidenceContract.mjs';
import {authorizeRevisionBody} from '../src/features/outreach/revision-policy.mjs';
import {authorize,eligible} from '../src/features/follow-ups/mutation-policy.mjs';
export function engagement(user,profile){
 const prospect={id:randomUUID(),company:'Synthetic company',domain:'example.invalid'};
 const contact={id:randomUUID(),name:'Synthetic contact',position:'CEO',primary:false,email:'contact@example.invalid'};
 const row={...prospect,icp_id:profile?.id,evaluation_id:randomUUID(),icp_revision:profile?.updated_at,current_revision:true,status:'qualified',mode:'icp_fit_only',exact_fit_score:95,contacts:[contact]};
 let evidence={version:randomUUID(),evidence:null};
 let draft={id:randomUUID(),stage:0,revision:1,subject:'Synthetic draft',body:'Synthetic text'};
 const outreach={id:randomUUID(),prospect_id:prospect.id,status:'draft',prospects:prospect};
 const sequence={id:randomUUID(),outreach_id:randomUUID(),stage:1,status:'due',revision_id:randomUUID(),approved:false,first_body:'Synthetic follow-up',original:{recipient:'contact@example.invalid'},outreach:{status:'sent',prospects:prospect}};
 const stopped={...sequence,id:randomUUID(),outreach_id:randomUUID(),outreach:{status:'replied',prospects:prospect}};
 const conflict=()=>[409,{error:'Stale or suppressed fixture record'}];
 return (method,path,b)=>{
 const u=new URL(path,'http://127.0.0.1:4199'),p=u.pathname;
 const record=()=>({...outreach,outreach_draft_revisions:[draft]});
 if(profile&&method==='GET'){
  if(['/api/prospects','/api/leads','/api/decision-makers','/api/prospects/'+row.id+'/decision-makers'].includes(p)){
   const page=Number(u.searchParams.get('page')||1),q=u.searchParams.get('q')||'';
   const match=(!u.searchParams.has('icpId')||u.searchParams.get('icpId')===row.icp_id)&&[row.company,row.domain].some(v=>v.toLowerCase().includes(q.toLowerCase()));
   return [200,{items:match&&page===1?[row]:[],total:Number(match),page,limit:25}];
  }
  if(p==='/api/dashboard'&&u.searchParams.get('view')==='founder')return [200,{counts:{total:1,qualified:1,highFit:1,contactedStage:0,followUpsDue:0},priorityProspects:[{...prospect,score:row.exact_fit_score}],activities:[]}];
  if(p==='/api/pipeline'){
   const visible=['all',''].includes(u.searchParams.get('filter')??'');
   return [200,{data:visible?[{...prospect,stage:'Ready to contact'}]:[],pagination:{total:Number(visible),page:1,limit:10},summary:{positiveReplies:0,bookingLinksSent:0,followUpsNeeded:0,stages:{'Ready to contact':1,Contacted:0,Interested:0,'Booking link sent':0,'Not interested':0}}}];
  }
 }
 if(method==='GET'){
 if(p==='/api/outreach')return [200,{outreach:[record()],total:1}];
 if(p==='/api/outreach/'+outreach.id)return [200,{outreach:record()}];
 if(p==='/api/follow-ups')return [200,{followUps:[sequence,stopped],total:2}];
 if(p==='/api/follow-ups/'+sequence.id)return [200,{followUp:sequence,replies:[],messages:[]}];
 if(p==='/api/follow-ups/'+stopped.id)return [200,{followUp:stopped,replies:[{id:stopped.id}],messages:[]}];
 if(p==='/api/prospects/'+prospect.id+'/company-evidence')return [200,evidence];
 return;
 }
 if(u.search)return;
 if(profile&&method==='PATCH'&&p==='/api/decision-makers/'+contact.id){
  if(contact.primary||Object.keys(b).length!==2||b.primary!==true||b.evaluationId!==row.evaluation_id)return conflict();
  contact.primary=true;
  return [200,{primary:true}];
 }
 try{
 if(method==='PUT'&&p==='/api/prospects/'+prospect.id+'/company-evidence'){
 if(b.version!==evidence.version)return conflict();const expected=evidencePayload(b.version,b.input);if(Object.keys(b).length!==2||Object.keys(b.input).length!==Object.keys(expected.input).length||Object.keys(expected.input).some(k=>expected.input[k]!==b.input[k]))return [400,{error:'Invalid evidence'}];
 const {sourceUrl,...fields}=expected.input;evidence={version:randomUUID(),evidence:{sourceUrl,fields,suppliedBy:user.id,suppliedAt:new Date().toISOString(),status:'founder_supplied_unverified'}};return [200,evidence];}
 if(method==='POST'&&p==='/api/outreach/revisions'){
 authorizeRevisionBody(JSON.stringify(b));if(b.revisionId!==draft.id||outreach.status!==(b.action==='revoke'?'approved':'draft'))return conflict();
 if(b.action!=='approve')draft={...draft,id:randomUUID(),revision:draft.revision+1,...(b.action==='edit'?{subject:b.subject,body:b.body}:{})};outreach.status=b.action==='approve'?'approved':'draft';return [200,{id:outreach.id,revisionId:draft.id,status:outreach.status}];}
 if(method==='PATCH'&&p==='/api/follow-ups/'+stopped.id)return conflict();
 if(method==='PATCH'&&p==='/api/follow-ups/'+sequence.id){authorize(JSON.stringify(b));if(!eligible(sequence,b))return conflict();if(b.action==='edit'){sequence.first_body=b.body;sequence.revision_id=randomUUID();sequence.approved=false;}else if(b.action==='approve')sequence.approved=true;else sequence.status={pause:'paused',resume:'due',cancel:'cancelled'}[b.action];return [200,{action:b.action}];}
 }catch{return [400,{error:'Invalid fixture mutation'}];}
 };
}
