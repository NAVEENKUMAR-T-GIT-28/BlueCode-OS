import bcrypt from 'bcryptjs';
import {randomBytes} from 'node:crypto';
import {docker} from './restricted-db.mjs';

// The only caller receives a newly provisioned stack from smoke(). Verify both
// labels and network membership before initializing either disposable owner.
export async function seedOwners(db){
 const call=(args,opts)=>docker(['--context','desktop-linux',...args],opts);
 const label='bluecode.restricted.owner';
 const owner=call(['network','inspect','--format','{{index .Labels "'+label+'"}}',db.network]);
 if(!/^[a-f0-9]{64}$/.test(owner))throw Error('Missing fixture ownership');
 const actual=call(['container','inspect','--format','{{index .Config.Labels "'+label+'"}} {{range .NetworkSettings.Networks}}{{.NetworkID}}{{end}}',db.pg]);
 if(actual!==owner+' '+db.network)throw Error('Unexpected database container');
 const accounts=[];
 for(const tag of ['Amber','Cobalt']){
  const email=tag.toLowerCase()+'@example.invalid';
  const password=randomBytes(20).toString('hex');
  const hash=await bcrypt.hash(password,10);
  const input=`begin;
  do $$ declare sid uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid(); iid uuid:=gen_random_uuid();
  jid uuid:=gen_random_uuid(); pid uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  eid uuid:=gen_random_uuid(); oid uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid();
  begin
   insert into startups(id,company_name,setup_complete,onboarding_completed_at,product,problem_solved,industry)
    values(sid,'${tag} Workspace',true,now(),'Fixture software','Manual tracking','Technology');
   insert into users(id,startup_id,name,email,password_hash) values(actor,sid,'${tag} Founder','${email}','${hash}');
   insert into subscriptions(startup_id,plan_code,ends_at) values(sid,'trial',now()+interval '15 days');
   insert into icps(id,startup_id,name,industries,roles,company_size,geography,pain_points,target_company_types,is_approved,approved_at,updated_at)
    values(iid,sid,'${tag} Target',array['Technology'],array['Owner'],'11-50','India','Manual tracking','B2B',true,now(),now());
   insert into icps(startup_id,name,industries,roles,company_size,geography,pain_points,target_company_types,is_approved,created_at)
    values(sid,'${tag} Draft',array['Technology'],array['Owner'],'11-50','India','Manual tracking','B2B',false,now()+interval '1 millisecond');
   insert into prospects(id,startup_id,company,domain,source) values(pid,sid,'${tag} Company','company.invalid','Synthetic integration');
   insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,pid,iid);
   insert into discovery_jobs(id,startup_id,founder_id,icp_id,revision,criteria_snapshot,request_key,requested_count,effective_count,status)
    values(jid,sid,actor,iid,now(),'{}','fixture-'||sid,25,25,'completed');
   insert into decision_makers(id,startup_id,prospect_id,name,email,position) values(person,sid,pid,'${tag} Contact','owner@company.invalid','Owner');
   insert into discovery_items(startup_id,job_id,prospect_id,observation,contact_ids)
    values(sid,jid,pid,'{"domain":"company.invalid","company":"${tag} Company"}',array[person]);
   insert into prospect_evaluations(id,startup_id,prospect_id,icp_id,icp_revision,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,exact_fit_score)
    values(eid,sid,pid,iid,now(),jid,'{}','1','1','icp_fit_only','qualified','initial',95);
   insert into outreach(id,startup_id,prospect_id,decision_maker_id,evaluation_id,subject,body,status)
    values(oid,sid,pid,person,eid,'${tag} Message','Fixture body','replied');
   insert into outreach_draft_revisions(startup_id,outreach_id,revision,subject,recipient,body,content_hash,context_snapshot)
    values(sid,oid,1,'${tag} Message','owner@company.invalid','Fixture body','fixture','{"domain":"company.invalid"}');
   insert into mail_messages(id,startup_id,request_key,outreach_id,sender,recipient,subject,body,thread_id,gmail_id,tracking_token,submission,accepted_at)
    values(mid,sid,'outreach:'||oid,oid,'sender@example.invalid','owner@company.invalid','${tag} Message','Fixture body','thread-'||sid,'fixture-'||sid,gen_random_uuid(),'SUBMITTED',now());
   insert into followup_sequences(startup_id,outreach_id,original_id,original_sent_at,status,first_body,final_body)
    values(sid,oid,mid,now(),'replied','','');
   insert into outreach_replies(startup_id,outreach_id,body,intent) values(sid,oid,'Fixture only','positive');
  end $$;
  commit;`;
  call(['exec','-i',db.pg,'psql','-X','-qAt','-U','postgres','-d','founder','-v','ON_ERROR_STOP=1'],{input});
  accounts.push({email,password,tag});
 }
 return accounts;
}
