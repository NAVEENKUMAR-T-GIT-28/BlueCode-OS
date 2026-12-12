-- BC-02. Legacy jobs without a verified snapshot remain inert.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin
 if bluecode_schema_version() is distinct from 23 then raise exception 'Expected schema 23'; end if;
end $$;

alter table discovery_jobs
 add column founder_id uuid, add column revision timestamptz,
 add column effective_count integer check(effective_count between 1 and requested_count),
 add column lease_token uuid, add column attempts integer not null default 0,
 add column page_offset integer not null default 0,
 add column pending_op text, add column pending_pid uuid,
 add column retry_at timestamptz, add column stopped boolean not null default false;
alter table hunter_requests add column discovery_op text, add column credit_unit text;
create unique index hunter_attempt_once on hunter_requests(startup_id,discovery_op) where discovery_op is not null;
alter table decision_makers add column linkedin_url text;

create table public.discovery_items(
 startup_id uuid not null, job_id uuid not null, prospect_id uuid not null,
 observed_at timestamptz not null default clock_timestamp(), company_type text, observation jsonb not null,
 contact_ids uuid[] not null default '{}', preferred_id uuid,
 dm_done boolean not null default false, issue text,
 primary key(job_id,prospect_id),
 foreign key(job_id,startup_id) references discovery_jobs(id,startup_id) on delete cascade,
 foreign key(prospect_id,startup_id) references prospects(id,startup_id) on delete cascade
);
alter table discovery_items enable row level security;
revoke all on discovery_items from public,anon,authenticated,service_role;
grant select,insert,update(dm_done,issue,contact_ids,preferred_id) on discovery_items to service_role;

create function public.guard_discovery_snapshot() returns trigger language plpgsql set search_path=pg_catalog,public,pg_temp as $$
begin
 if (old.startup_id,old.founder_id,old.icp_id,old.revision,old.criteria_snapshot,old.request_key,old.requested_count,old.effective_count)
 is distinct from (new.startup_id,new.founder_id,new.icp_id,new.revision,new.criteria_snapshot,new.request_key,new.requested_count,new.effective_count)
 then raise exception 'Immutable discovery context'; end if;
 return new;
end $$;
create trigger immutable_discovery before update on discovery_jobs for each row execute function guard_discovery_snapshot();

create function public.discovery_progress(sid uuid,actor uuid,jid uuid) returns jsonb
language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
 select jsonb_build_object('jobId',j.id,'icpId',j.icp_id,'revision',j.revision,'status',j.status,
 'requestedCount',j.requested_count,'effectiveCount',j.effective_count,'reason',j.last_error,
 'discovered',(select count(*) from discovery_items where job_id=j.id),
 'evaluated',(select count(*) from prospect_evaluations where discovery_job_id=j.id and status<>'fit_processing'),
 'qualified',(select count(*) from prospect_evaluations where discovery_job_id=j.id and status='qualified'),
 'searched',(select count(*) from discovery_items where job_id=j.id and dm_done))
 from discovery_jobs j where j.id=jid and j.startup_id=sid and j.founder_id=actor
 and exists(select from users where id=actor and startup_id=sid)
$$;

create function public.submit_discovery(sid uuid,actor uuid,iid uuid,batch integer,req uuid) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare w startups; i icps; j discovery_jobs; remaining integer; sub subscriptions; budget numeric;
begin
 select * into w from startups where id=sid and status='active' for update;
 if not found or w.onboarding_completed_at is null or not exists(select from users where id=actor and startup_id=sid)
 then raise exception 'ONBOARDING_REQUIRED'; end if;
 if batch is null or batch not in(25,50,100) or req is null then raise exception 'INVALID_BATCH'; end if;
 select * into j from discovery_jobs where startup_id=sid and request_key=req::text;
 if found then
   if j.founder_id is distinct from actor or j.icp_id is distinct from iid or j.requested_count<>batch then raise exception 'REQUEST_CONFLICT'; end if;
   return discovery_progress(sid,actor,j.id);
 end if;
 select * into i from icps where startup_id=sid and id=iid and is_approved and approved_at=updated_at for share;
 if not found then raise exception 'APPROVED_ICP_REQUIRED'; end if;
 if exists(select from discovery_jobs where startup_id=sid and icp_id=iid and
 (status in ('queued','discovering','qualifying','finding_contacts') or pending_op is not null))
 then raise exception 'ACTIVE_DISCOVERY'; end if;
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing')
 and started_at<=clock_timestamp() and ends_at>clock_timestamp() for update;
 if not found then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select (v->>'remaining')::int into remaining from jsonb_array_elements(founder_allowance_usage(sid,actor)->'categories') v where v->>'category'='prospects';
 if coalesce(remaining,0)<1 then raise exception 'ALLOWANCE_EXHAUSTED'; end if;
 select api_cost_cap_inr into budget from plans where code=sub.plan_code;
 if budget is null or (select count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)>0 or
 coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0)) else cost_inr end),0)>=budget
 from usage_events where startup_id=sid and subscription_id=sub.id) then raise exception 'SERVICE_LIMIT_REACHED'; end if;
 insert into discovery_jobs(startup_id,founder_id,icp_id,revision,criteria_snapshot,request_key,requested_count,effective_count)
 values(sid,actor,iid,i.approved_at,jsonb_build_object('icp',to_jsonb(i),'product',w.product,'problem',w.problem_solved),
 req::text,batch,least(batch,remaining)) returning * into j;
 return discovery_progress(sid,actor,j.id);
end $$;

-- Lease tokens are internal fencing values, never returned to Founder clients.
create function public.claim_discovery() returns jsonb language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp as $$
declare j discovery_jobs;
begin
 select * into j from discovery_jobs where founder_id is not null and revision is not null
 and status in ('queued','discovering','qualifying','finding_contacts')
 and (lease_until is null or lease_until<=clock_timestamp())
 and (retry_at is null or retry_at<=clock_timestamp())
 order by created_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 if j.pending_op is not null or j.attempts>=3 then
   update discovery_jobs set status='paused',last_error=case when pending_op is null then 'RETRY_LIMIT' else 'RECONCILE_PROVIDER' end where id=j.id;
   return null;
 end if;
 update discovery_jobs set lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '90 seconds',
 attempts=attempts+1,status=case when status='queued' then 'discovering' else status end
 where id=j.id returning * into j;
 return to_jsonb(j);
end $$;

create function public.discovery_step(sid uuid,actor uuid,jid uuid,token uuid,action text,payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare j discovery_jobs; op text; pid uuid; p prospects; u usage_events; v jsonb; n int:=0; take int;
 valid boolean; result text; phase text; problem text; charge numeric; observation_start timestamptz; cid uuid; contacts int; allowed boolean;
begin
 perform 1 from startups where id=sid for update;
 select * into j from discovery_jobs where id=jid and startup_id=sid and founder_id=actor for update;
 if not found or not exists(select from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if action='cancel' then
   update discovery_jobs set stopped=true,status='cancelled',finished_at=clock_timestamp()
    where id=jid and status in ('queued','discovering','qualifying','finding_contacts','paused');
   return discovery_progress(sid,actor,jid);
 end if;
 if token is null or j.lease_token is distinct from token then raise exception 'Lease lost'; end if;
 valid:=not j.stopped and exists(select from icps i join startups w on w.id=i.startup_id
   where i.startup_id=sid and i.id=j.icp_id and i.is_approved and i.approved_at=i.updated_at and i.approved_at=j.revision
   and w.status='active' and w.onboarding_completed_at is not null)
   and exists(select from subscriptions where startup_id=sid and status in ('active','trialing')
    and started_at<=clock_timestamp() and ends_at>clock_timestamp());
 -- A late receipt may settle only the recorded operation, even after cancellation.
 if action='receipt' then
   op:=j.pending_op;
   if op is null or op is distinct from payload->>'op' then raise exception 'Wrong receipt'; end if;
   select * into strict u from usage_events where startup_id=sid and operation_key=op and user_id=actor;
   update hunter_requests set http_status=(payload->>'http')::int,reported_credits=(payload->>'credits')::numeric,
    credit_unit=payload->>'unit' where startup_id=sid and discovery_op=op returning requested_at into strict observation_start;
   if payload->>'state'='uncertain' then
     perform settle_allowance(sid,actor,op,'uncertain',0,null);
     update discovery_jobs set status=case when stopped then 'cancelled' else 'paused' end,last_error='RECONCILE_PROVIDER',lease_until=null where id=jid;
     return null;
   end if;
   if payload->>'state'='failed' then
     perform settle_allowance(sid,actor,op,'failed',0,(payload->>'cost')::numeric);
     if payload->>'http'='451' and j.pending_pid is not null then
       insert into hunter_suppressions select lower(domain) from prospects where id=j.pending_pid on conflict do nothing;
     end if;
     update discovery_jobs set pending_op=null,pending_pid=null,lease_until=null,lease_token=null,
       last_error='PROVIDER_REJECTED',status=case when stopped then 'cancelled'
         when payload->>'http'='429' and attempts<3 and valid and payload->>'cost' is not null then j.status else 'failed' end,
       retry_at=clock_timestamp()+make_interval(secs=>greatest(2^attempts,(payload->>'delay')::float)) where id=jid;
     return null;
   end if;
   if payload->>'state' is distinct from 'confirmed' or jsonb_typeof(payload->'items') is distinct from 'array' then raise exception 'Invalid receipt'; end if;
   charge:=(payload->>'cost')::numeric;
   if observation_start+interval '30 days'<=clock_timestamp() then valid:=false; end if;
   if j.pending_pid is null then
     if valid and exists(select from subscriptions where id=u.subscription_id and startup_id=sid and status in ('active','trialing') and ends_at>clock_timestamp()) then
      for v in select value from jsonb_array_elements(payload->'items') loop
       exit when n>=u.reserved_units;
       if exists(select from hunter_suppressions where domain=v->>'domain') then continue; end if;
       insert into prospects(startup_id,company,domain,industry,location,company_size,description,source,data_expires_at)
        values(sid,v->>'company',v->>'domain',v->>'industry',v->>'location',v->>'company_size',v->>'description','Hunter',observation_start+interval '30 days')
        on conflict do nothing returning id into pid;
       if found then n:=n+1;
       else
        select id into pid from prospects where startup_id=sid and lower(domain)=v->>'domain'
         and (data_expires_at is null or data_expires_at>clock_timestamp());
       end if;
       if pid is null then continue; end if;
       insert into prospect_icps(startup_id,prospect_id,icp_id) values(sid,pid,j.icp_id) on conflict do nothing;
       -- First observation wins within this job. Never fill its gaps from the domain cache.
       insert into discovery_items(startup_id,job_id,prospect_id,company_type,observed_at,observation)
        values(sid,jid,pid,v->>'company_type',observation_start,jsonb_build_object(
          'domain',v->>'domain','company',v->>'company','industry',v->>'industry',
          'location',v->>'location','size',v->>'company_size','description',v->>'description',
          'operation',op,'source','Hunter')) on conflict do nothing;
      end loop;
     end if;
     select count(*) into take from discovery_items where job_id=jid;
     phase:=case when take<j.effective_count and (payload->>'more')::boolean and j.page_offset<9900 then 'discovering' else 'qualifying' end;
     update discovery_jobs set page_offset=page_offset+u.reserved_units where id=jid;
   else
     pid:=j.pending_pid;
     phase:='finding_contacts';
     n:=1;
     select * into strict p from prospects where id=pid and startup_id=sid for update;
     if valid and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
       and exists(select from discovery_items d where d.job_id=jid and d.prospect_id=pid
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp())
       and not exists(select from hunter_suppressions where domain=lower(p.domain)) then
       for v in select value from jsonb_array_elements(payload->'items') loop
         if not exists(select from jsonb_array_elements_text(j.criteria_snapshot#>'{icp,roles}') role_name
            where lower(btrim(role_name))=lower(btrim(v->>'position'))) then continue; end if;
         select id into cid from decision_makers where prospect_id=pid and startup_id=sid
           and lower(email)=lower(v->>'email') and lower(btrim(position))=lower(btrim(v->>'position'))
           and (data_expires_at is null or data_expires_at>clock_timestamp());
         if cid is null then
         select count(*) into contacts from decision_makers where prospect_id=pid;
         if contacts>=3 then continue; end if;
         insert into decision_makers(startup_id,prospect_id,name,first_name,last_name,email,position,department,seniority,
           is_decision_maker,is_primary,confidence,verification,provenance,linkedin_url,data_expires_at)
         values(sid,pid,v->>'name',v->>'first',v->>'last',v->>'email',v->>'position',v->>'department',v->>'seniority',
           true,(v->>'primary')::boolean and not exists(select from decision_makers where prospect_id=pid and is_primary),
           (v->>'confidence')::integer,v->>'verification','Hunter',v->>'linkedin',observation_start+interval '30 days')
         on conflict do nothing returning id into cid;
         end if;
         if cid is not null then
           update discovery_items set contact_ids=array_append(contact_ids,cid),
             preferred_id=case when (v->>'primary')::boolean then cid else preferred_id end
             where job_id=jid and prospect_id=pid and not (cid=any(contact_ids)) and cardinality(contact_ids)<3;
         end if;
       end loop;
     end if;
     update discovery_items set dm_done=true,issue=payload->>'issue' where job_id=jid and prospect_id=pid;
   end if;
   perform settle_allowance(sid,actor,op,'confirmed',n,charge);
   update discovery_jobs set pending_op=null,pending_pid=null,attempts=case when j.lease_until>clock_timestamp() then 1 else 0 end,last_error=case when not valid then 'CONTEXT_CHANGED' end,
    status=case when stopped then 'cancelled' when not valid then 'paused' else phase end where id=jid;
   return null;
 end if;

 if j.lease_until is null or j.lease_until<=clock_timestamp() or j.status not in ('discovering','qualifying','finding_contacts')
 then raise exception 'Lease lost'; end if;
 if action='renew' then
   update discovery_jobs set lease_until=clock_timestamp()+interval '90 seconds' where id=jid;
   return null;
 end if;
 if j.pending_op is not null then raise exception 'Reconciliation required'; end if;
 if not valid then problem:='CONTEXT_CHANGED';
 elsif action='pause' then problem:=payload->>'reason';
 elsif action='next' then
   phase:=j.status;
   if phase='discovering' then
     select j.effective_count-count(*) into take from discovery_items where job_id=jid;
     select least(take,(x->>'remaining')::int) into take from jsonb_array_elements(founder_allowance_usage(sid,actor)->'categories') x where x->>'category'='prospects';
     if coalesce(take,0)<=0 then problem:='ALLOWANCE_EXHAUSTED'; end if;
   else
     if exists(select from prospect_evaluations where discovery_job_id=jid and status='fit_processing') then
       problem:='RECONCILE_AI';
     elsif phase='qualifying' then
       select d.prospect_id into pid from discovery_items d join prospects q on q.id=d.prospect_id
        where d.job_id=jid and d.issue is null and not exists(select from prospect_evaluations e
          where e.startup_id=sid and e.prospect_id=q.id and e.icp_id=j.icp_id and e.icp_revision=j.revision
          and e.scoring_version='1' and e.prompt_version='1' and e.mode='icp_fit_only')
        order by d.prospect_id limit 1;
       if found then return jsonb_build_object('kind','fit','pid',pid); end if;
       phase:='finding_contacts';
       update discovery_jobs set status=phase where id=jid;
     end if;
     if problem is null then
       select q.* into p from discovery_items d join prospects q on q.id=d.prospect_id
        join prospect_evaluations e on e.discovery_job_id=d.job_id and e.prospect_id=q.id
        where d.job_id=jid and d.observation->>'domain'=lower(q.domain)
         and d.observed_at+interval '30 days'>clock_timestamp() and not d.dm_done and e.startup_id=sid and e.icp_id=j.icp_id and e.icp_revision=j.revision
         and e.status='qualified' and e.qualification_blocked_reason is null
         and (q.data_expires_at is null or q.data_expires_at>clock_timestamp())
         and not exists(select from hunter_suppressions where domain=lower(q.domain))
        order by q.id limit 1;
       if not found then
         select exists(select from discovery_items d left join prospect_evaluations e on e.discovery_job_id=jid and e.prospect_id=d.prospect_id
           where d.job_id=jid and (d.issue is not null or e.id is null or e.status in ('insufficient_data','failed','fit_passed') or (e.status='qualified' and not d.dm_done))) into allowed;
         update discovery_jobs set status=case when allowed then 'partial' else 'completed' end,
          last_error=case when allowed then 'REVIEW_RESULTS' end,finished_at=clock_timestamp(),lease_until=null,lease_token=null where id=jid;
         return null;
       end if;
       pid:=p.id;
       take:=1;
       if payload->>'dmBound' is null or (payload->>'dmBound')::numeric<=0 then problem:='DM_COST_UNVERIFIED'; end if;
     end if;
   end if;
   if problem is null then
     op:='hunter:'||jid||':'||coalesce(pid::text,'page-'||j.page_offset)||':'||j.attempts;
     result:=reserve_allowance(sid,actor,op,case when pid is null then 'prospects' else 'dm' end,take,
       case when pid is null then 0 else (payload->>'dmBound')::numeric end);
     if result='reserved' then
       insert into hunter_requests(startup_id,operation,discovery_op) values(sid,case when pid is null then 'discover' else 'domain-search' end,op);
       update discovery_jobs set pending_op=op,pending_pid=pid where id=jid;
       return jsonb_build_object('kind',case when pid is null then 'discover' else 'domain-search' end,
         'op',op,'domain',p.domain,'offset',j.page_offset,'limit',take);
     end if;
     problem:=result;
   end if;
 else raise exception 'Invalid action'; end if;
 update discovery_jobs set status='paused',last_error=problem,lease_until=null,lease_token=null where id=jid;
 return null;
end $$;

create or replace function public.begin_fit_evaluation(sid uuid, actor uuid, pid uuid, iid uuid, job uuid, req text) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare w startups; p prospects; i icps; eid uuid; snapshot jsonb; blocked text; offering text; context jsonb; classification text; observed jsonb;
begin
 select * into w from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 if not exists(select 1 from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp()) then raise exception 'SUBSCRIPTION_REQUIRED'; end if;
 select * into i from icps where id=iid and startup_id=sid
   and is_approved and approved_at=updated_at for share;
 if not found then raise exception 'Invalid evaluation context'; end if;
 select * into p from prospects where id=pid and startup_id=sid and (data_expires_at is null or data_expires_at>clock_timestamp()) for share;
 if not found or not exists(select 1 from prospect_icps where startup_id=sid and prospect_id=pid and icp_id=iid) then raise exception 'Invalid evaluation context'; end if;
 if job is not null then
   select j.criteria_snapshot,d.company_type,d.observation into context,classification,observed
     from discovery_jobs j join discovery_items d on d.job_id=j.id
     where j.id=job and j.startup_id=sid and j.founder_id=actor and j.icp_id=iid
       and j.revision=i.approved_at and j.status='qualifying' and j.lease_until>clock_timestamp()
       and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
       and req=j.lease_token::text||':'||pid and d.prospect_id=pid
       and not exists(select from hunter_suppressions where domain=lower(p.domain)) for share of j;
   if not found then raise exception 'Invalid evaluation context'; end if;
   p.industry:=observed->>'industry';
   p.location:=observed->>'location';
   p.company_size:=observed->>'size';
   p.description:=observed->>'description';
   w.product:=context->>'product';
   w.problem_solved:=context->>'problem';
 end if;
 if req is null or length(btrim(req)) not between 1 and 120 or length(req)>120 then raise exception 'Invalid request'; end if;
 if exists(select 1 from prospect_evaluations where startup_id=sid and (request_key=req or (prospect_id=pid and icp_id=iid and icp_revision=i.approved_at and scoring_version='1' and prompt_version='1' and mode='icp_fit_only'))) then raise exception 'Duplicate evaluation'; end if;
 offering:=concat_ws(E'\n',nullif(btrim(w.product),''),nullif(btrim(w.problem_solved),''));
 if nullif(btrim(i.exclusions),'') is not null then blocked:='UNMAPPED_EXCLUSIONS';
 elsif nullif(btrim(w.product),'') is null or nullif(btrim(w.problem_solved),'') is null or length(offering)>600 then blocked:='INCOMPLETE_OFFERING';
 elsif cardinality(i.industries)>10 or exists(select 1 from unnest(i.industries) v where v is null or length(btrim(v)) not between 1 and 200) or length(coalesce(i.target_company_types,''))>200 or length(coalesce(p.description,''))>1200 then blocked:='UNMAPPED_EVIDENCE'; end if;
 snapshot:=jsonb_build_object('criteria',jsonb_build_object('industry',to_jsonb(i.industries),'geography',jsonb_build_array(btrim(i.geography)),'size',jsonb_build_array(btrim(i.company_size)),'type',case when nullif(btrim(i.target_company_types),'') is null then '[]'::jsonb else jsonb_build_array(btrim(i.target_company_types)) end),
 'company',jsonb_build_object('industry',nullif(btrim(p.industry),''),'geography',nullif(btrim(p.location),''),'size',nullif(btrim(p.company_size),''),'type',classification,'description',case when length(p.description)<=1200 then nullif(btrim(p.description),'') end),
 'offering',offering,'exclusions',jsonb_build_object('industry','[]'::jsonb,'geography','[]'::jsonb,'size','[]'::jsonb,'type','[]'::jsonb));
 insert into prospect_evaluations(startup_id,prospect_id,icp_id,discovery_job_id,criteria_snapshot,scoring_version,prompt_version,mode,status,request_key,icp_revision)
 values(sid,pid,iid,job,snapshot||jsonb_build_object('mappingBlockedReason',blocked),'1','1','icp_fit_only','fit_processing',req,i.approved_at) returning id into eid;
 return jsonb_build_object('evaluationId',eid,'input',snapshot,'blockedReason',blocked);
end $$;
revoke all on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.begin_fit_evaluation(uuid,uuid,uuid,uuid,uuid,text) to service_role;

create or replace function public.reserve_ai_execution(sid uuid, actor uuid, op text, workflow text, version text, model text) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare result text;
begin
 if workflow is null or workflow not in ('intelligence.icp_fit','outreach.generate') or version is null or length(version) not between 1 and 64 or model is null or length(model) not between 1 and 100 then raise exception 'Invalid AI metadata' using errcode='22023'; end if;
 -- Recheck under the same workspace lock immediately before reserving fit usage.
 if workflow='intelligence.icp_fit' then
   perform 1 from startups where id=sid for update;
   perform 1 from prospect_evaluations e join icps i on i.startup_id=e.startup_id and i.id=e.icp_id
    where e.startup_id=sid and e.id=substring(op from 5)::uuid and op='fit:'||e.id::text
      and e.status='fit_processing' and e.request_key is not null and (e.discovery_job_id is null or exists(select from discovery_jobs j join discovery_items d on d.job_id=j.id join prospects p on p.id=d.prospect_id
        where j.id=e.discovery_job_id and j.startup_id=sid and j.founder_id=actor and j.status='qualifying'
          and j.icp_id=e.icp_id and j.revision=e.icp_revision and j.lease_until>clock_timestamp()
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
          and d.prospect_id=e.prospect_id and e.request_key=j.lease_token::text||':'||e.prospect_id
          and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
          and not exists(select from hunter_suppressions where domain=lower(p.domain))))
      and e.prompt_version=version and e.mode='icp_fit_only'
      and e.criteria_snapshot->'mappingBlockedReason'='null'::jsonb
      and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is not null
      and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
    for share of i,e;
   if not found then raise exception 'Invalid evaluation context'; end if;
 end if;
 result:=reserve_allowance(sid,actor,op,'ai',0,0);
 if result='reserved' then
 update usage_events set runtime_ai=jsonb_build_object('workflow',workflow,'promptVersion',version,'provider','ollama','model',model) where startup_id=sid and operation_key=op;
 end if;
 return result;
end $$;
create or replace function public.finish_fit_evaluation(sid uuid, actor uuid, eid uuid, result jsonb) returns text
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare e prospect_evaluations; s text; fit numeric; op text; q text; r text; blocked text; current_cycle uuid;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied'; end if;
 select * into strict e from prospect_evaluations where id=eid and startup_id=sid and request_key is not null for update;
 if e.status<>'fit_processing' then return 'duplicate'; end if;
 if (e.discovery_job_id is not null and not exists(select from discovery_jobs j join discovery_items d on d.job_id=j.id join prospects p on p.id=d.prospect_id
        where j.id=e.discovery_job_id and j.startup_id=sid and j.founder_id=actor and j.status='qualifying'
          and j.icp_id=e.icp_id and j.revision=e.icp_revision and j.lease_until>clock_timestamp()
          and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>clock_timestamp()
          and d.prospect_id=e.prospect_id and e.request_key=j.lease_token::text||':'||e.prospect_id
          and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
          and not exists(select from hunter_suppressions where domain=lower(p.domain)))) or not (e.criteria_snapshot ? 'mappingBlockedReason') then
   raise exception 'Invalid evaluation context';
 end if;
 if e.criteria_snapshot->>'mappingBlockedReason' is not null and result->>'status' is distinct from 'insufficient_data' then raise exception 'Snapshot mapping blocked'; end if;
 s:=result->>'status';
 op:=result->'aiReceipt'->>'operationKey';
 if s is null or s not in ('fit_passed','fit_failed','insufficient_data','failed')
    or not (result ? 'fitScore') or jsonb_typeof(result->'fitScore') not in ('number','null')
    or jsonb_typeof(result->'confidence') not in ('number','null')
    or jsonb_typeof(result->'components') <> 'object' then
   raise exception 'Invalid result';
 end if;
 fit:=(result->>'fitScore')::numeric;
 if fit not between 0 and 100 or (result->>'confidence')::numeric not between 0 and 100
    or (fit is null and result->>'confidence' is not null)
    or (s='fit_passed' and (fit is null or fit<70))
    or (s='fit_failed' and fit>=70)
    or (s in ('insufficient_data','failed') and fit is not null)
    or (fit is null and result #>> '{components,relevance}' is not null)
    or exists (select from jsonb_each(result->'components') c
               where case jsonb_typeof(c.value)
                 when 'null' then false
                 when 'number' then c.value::numeric not between 0 and 100
                 else true end) then
   raise exception 'Invalid result';
 end if;

 -- Only a confirmed, deterministic exclusion can fail fit without a score.
 if s='fit_failed' and fit is null then
   if result->>'reason' is distinct from 'confirmed_exclusion' or result->>'aiReceipt' is not null
      or jsonb_typeof(result->'excluded') is distinct from 'array' then
     raise exception 'Invalid exclusion';
   end if;
   if jsonb_array_length(result->'excluded')=0 or exists (
     select from jsonb_array_elements_text(result->'excluded') as x(field)
     where field is null or field not in ('industry','geography','size','type')
        or not exists (
          select from jsonb_array_elements_text(e.criteria_snapshot->'exclusions'->field) as v(label)
          where lower(normalize(btrim(label),NFKC)) =
                lower(normalize(btrim(e.criteria_snapshot->'company'->>field),NFKC))
        )
   ) then raise exception 'Invalid exclusion'; end if;
 elsif result ? 'excluded' or result->>'reason'='confirmed_exclusion' then
   raise exception 'Invalid exclusion';
 end if;
 if op is not null and (op<>'fit:'||eid::text or not exists(select 1 from usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='ai' and outcome='confirmed' and runtime_ai->>'workflow'='intelligence.icp_fit')) then raise exception 'Invalid AI receipt'; end if;
 if fit is not null and nullif(btrim(e.criteria_snapshot #>> '{company,type}'),'') is null then
   raise exception 'Missing company type evidence';
 end if;
 if fit is not null and op is null then raise exception 'Missing AI receipt'; end if;
 perform 1 from icps where id=e.icp_id and startup_id=sid and is_approved
   and approved_at=updated_at and approved_at=e.icp_revision for share;
 if not found then
   -- Keep the original input and accounting link. Never publish stale model output.
   update prospect_evaluations
      set status='failed', reason='STALE_ICP_REVISION', qualification_blocked_reason=null,
          fit_score=null, exact_fit_score=null, final_score=null, confidence=null,
          components='{}', evidence='[]', operation_key=coalesce(op,e.operation_key),
          completed_at=clock_timestamp()
    where id=eid and startup_id=sid;
   return 'failed';
 end if;
 if s='fit_passed' then
 select id into current_cycle from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp();
 q:='qualified:'||e.prospect_id::text;
 if current_cycle is null then blocked:='SUBSCRIPTION_REQUIRED';
 elsif exists(select 1 from usage_events where startup_id=sid and operation_key=q and subscription_id is distinct from current_cycle) then blocked:='REQUALIFICATION_POLICY_UNRESOLVED';
 elsif not exists(select 1 from usage_events where startup_id=sid and operation_key=q and allowance_category='qualified' and outcome='confirmed' and units=1 and subscription_id=current_cycle) then
 r:=reserve_allowance(sid,actor,q,'qualified',1,0);
 if r<>'reserved' then blocked:=r; else
 r:=settle_allowance(sid,actor,q,'confirmed',1,0);
 if r<>'settled' then raise exception 'Qualification settlement failed'; end if;
 end if;
 end if;
 if blocked is null then s:='qualified'; end if;
 end if;
 update prospect_evaluations set status=s,qualification_blocked_reason=blocked,exact_fit_score=fit,fit_score=floor(fit)::int,confidence=(result->>'confidence')::numeric,components=coalesce(result->'components','{}'),evidence=coalesce(result->'evidenceReferences','[]'),reason=result->>'reason',operation_key=op,completed_at=clock_timestamp() where id=eid;
 return coalesce(blocked,s);
end $$;
revoke all on function public.finish_fit_evaluation(uuid,uuid,uuid,jsonb) from public,anon,authenticated;

create function public.read_discovery(sid uuid,actor uuid,options jsonb)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$
 with params as (
   select (options->>'icpId')::uuid iid,(options->>'prospectId')::uuid pid,
     (options->>'evaluationId')::uuid eid,coalesce(options->>'q','') term,
     least(100,greatest(1,(options->>'limit')::int)) size,greatest(1,(options->>'page')::int) page,
     options->>'view' kind
 ), candidates as (
   select p.id,coalesce(e.observation->>'company',p.company) company,p.domain,
    case when e.id is null then p.description else e.criteria_snapshot#>>'{company,description}' end description,
    case when e.id is null then p.industry else e.criteria_snapshot#>>'{company,industry}' end industry,
    case when e.id is null then p.location else e.criteria_snapshot#>>'{company,geography}' end location,
    case when e.id is null then p.company_size else e.criteria_snapshot#>>'{company,size}' end company_size,
    p.created_at,coalesce(e.observation->>'source',p.source) source,e.observed_at,e.discovery_job_id,p.data_expires_at,
    e.contact_ids,e.preferred_id,e.target_roles,
    e.id evaluation_id,e.icp_id,e.icp_revision,e.mode,e.status,e.exact_fit_score,e.final_score,e.confidence,
    e.evidence,e.reason,e.components,e.qualification_blocked_reason,e.created_at evaluated_at,e.current_revision,
    e.company_type,e.issues,
    case when e.exact_fit_score is null then 'Unscored' when e.exact_fit_score>=90 then 'Hot'
      when e.exact_fit_score>=70 then 'High' when e.exact_fit_score>=50 then 'Medium' else 'Low' end priority
   from params x cross join prospects p
   left join lateral (
     select a.*,i.roles target_roles,d.observation,d.observed_at,d.contact_ids,d.preferred_id,coalesce(i.is_approved and i.updated_at=i.approved_at and i.approved_at=a.icp_revision,false) current_revision,
       a.criteria_snapshot#>>'{company,type}' company_type,d.issue issues
     from prospect_evaluations a join icps i on i.id=a.icp_id and i.startup_id=sid
     left join discovery_items d on d.job_id=a.discovery_job_id and d.prospect_id=p.id
     where a.startup_id=sid and a.prospect_id=p.id and (x.iid is null or a.icp_id=x.iid)
      and (a.discovery_job_id is null or (d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>now()))
      and (x.kind<>'contacts' or exists(select from decision_makers m where m.id=any(d.contact_ids)
         and m.prospect_id=p.id and m.startup_id=sid and exists(select from unnest(i.roles) r where lower(btrim(r))=lower(btrim(m.position))) and (m.data_expires_at is null or m.data_expires_at>now())))
      and (x.eid is null or a.id=x.eid)
      and (x.kind not in ('leads','contacts') or (a.status='qualified' and a.qualification_blocked_reason is null
        and i.is_approved and i.updated_at=i.approved_at and i.approved_at=a.icp_revision
        and (a.mode='full' or (options->>'development')::boolean)))
     order by current_revision desc,a.created_at desc,a.id limit case when x.kind='history' then null else 1 end
   ) e on true
   where p.startup_id=sid and exists(select from users where id=actor and startup_id=sid)
     and (p.data_expires_at is null or p.data_expires_at>now())
     and not exists(select from hunter_suppressions where domain=lower(p.domain))
     and (x.pid is null or p.id=x.pid) and (x.iid is null or exists(select from prospect_icps where prospect_id=p.id and icp_id=x.iid and startup_id=sid))
     and (x.kind='prospects' or e.id is not null)
     and strpos(lower(concat_ws(' ',coalesce(e.observation->>'company',p.company),p.domain)),lower(x.term))>0
 ), filtered as (
   select * from candidates where (options->>'priority' is null or priority=options->>'priority')
    and (options->>'status' is null or status=options->>'status')
 ), page_rows as (
   select f.*,coalesce((select jsonb_agg(jsonb_build_object('type',s.signal_type,'description',s.description,'confidence',s.confidence) order by s.created_at desc) from prospect_signals s where s.startup_id=sid and s.prospect_id=f.id),'[]') signals,
    coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.name,'email',m.email,'position',m.position,
    'confidence',m.confidence,'primary',coalesce(m.id=f.preferred_id,false),'verification',m.verification,'linkedin',m.linkedin_url)
    order by (m.id=f.preferred_id) desc,m.id) from decision_makers m where m.id=any(f.contact_ids) and m.startup_id=sid and m.prospect_id=f.id
    and exists(select from unnest(f.target_roles) r where lower(btrim(r))=lower(btrim(m.position)))
    and f.status='qualified' and f.current_revision and (f.mode='full' or (options->>'development')::boolean)
    and (m.data_expires_at is null or m.data_expires_at>now())),'[]') contacts
   from filtered f order by case when options->>'view'='history' then evaluated_at end desc,
     case when (options->>'development')::boolean then exact_fit_score else final_score end desc nulls last,
     created_at desc,id,evaluation_id
   limit (select size from params) offset (select (page-1)*size from params)
 )
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(page_rows)-'target_roles'-'contact_ids'-'preferred_id') from page_rows),'[]'),
  'total',(select count(*) from filtered),'page',x.page,'limit',x.size,
  'latestJob',(select discovery_progress(sid,actor,j.id) from discovery_jobs j where j.startup_id=sid and j.founder_id=actor
    and j.icp_id=x.iid order by j.created_at desc,j.id limit 1)) from params x
$$;

create function public.choose_primary(sid uuid,actor uuid,contact uuid,development boolean,evaluation uuid)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare pid uuid;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select from users where id=actor and startup_id=sid) then return false; end if;
 select p.id into pid from decision_makers m join prospects p on m.prospect_id=p.id
 where m.id=contact and m.startup_id=sid and p.startup_id=sid
 and (m.data_expires_at is null or m.data_expires_at>now()) and (p.data_expires_at is null or p.data_expires_at>now())
 and not exists(select from hunter_suppressions where domain=lower(p.domain))
 and exists(select from prospect_evaluations e join icps i on i.id=e.icp_id and i.startup_id=sid
  where e.prospect_id=p.id and e.startup_id=sid and e.status='qualified' and e.qualification_blocked_reason is null
   and (development or e.mode='full') and i.is_approved and i.approved_at=i.updated_at and e.icp_revision=i.approved_at)
 for update of p;
 if not found then return false; end if;
 update discovery_items d set preferred_id=contact from prospect_evaluations e
 join icps i on i.id=e.icp_id and i.startup_id=sid
 join prospects p on p.id=e.prospect_id and p.startup_id=sid
 where e.id=choose_primary.evaluation and e.startup_id=sid and e.prospect_id=pid and e.status='qualified'
   and e.qualification_blocked_reason is null and (development or e.mode='full')
   and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
   and d.job_id=e.discovery_job_id and d.prospect_id=pid and d.startup_id=sid
   and d.observation->>'domain'=lower(p.domain) and d.observed_at+interval '30 days'>now()
   and contact=any(d.contact_ids)
   and exists(select from decision_makers m,unnest(i.roles) r where m.id=contact and lower(btrim(r))=lower(btrim(m.position)));
 return found;
end $$;

do $$ declare f regprocedure; begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
 and proname in ('guard_discovery_snapshot','discovery_progress','submit_discovery','claim_discovery','discovery_step','read_discovery','choose_primary') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 24 $$;
commit;
