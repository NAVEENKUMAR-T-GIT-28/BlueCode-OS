-- BC02: bind removal receipts to the reserved Hunter domain, never mutable prospects.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 39 then raise exception 'Expected schema 39'; end if; end $$;
alter table public.hunter_requests add column dispatched_domain text;
-- Historical identities are deliberately not inferred or backfilled.
create function public.guard_hunter_dispatched_domain() returns trigger language plpgsql
set search_path=pg_catalog,public,pg_temp as $$
begin
 if new.dispatched_domain is distinct from old.dispatched_domain then
   raise exception 'Immutable Hunter domain' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function public.guard_hunter_dispatched_domain() from public,anon,authenticated;
create trigger immutable_hunter_dispatched_domain before update on public.hunter_requests
 for each row execute function public.guard_hunter_dispatched_domain();
create or replace function public.discovery_step(sid uuid,actor uuid,jid uuid,token uuid,action text,payload jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare j discovery_jobs; op text; pid uuid; p prospects; u usage_events; v jsonb; n int:=0; take int; accepted int:=0;
 valid boolean; result text; phase text; problem text; charge numeric; observation_start timestamptz; cid uuid; contacts int; allowed boolean; requested_domain text;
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
    credit_unit=payload->>'unit' where startup_id=sid and discovery_op=op returning requested_at, dispatched_domain into strict observation_start, requested_domain;
   if payload->>'state'='uncertain' then
     perform settle_allowance(sid,actor,op,'uncertain',0,null);
     update discovery_jobs set status=case when stopped then 'cancelled' else 'paused' end,last_error='RECONCILE_PROVIDER',lease_until=null where id=jid;
     return null;
   end if;
   if payload->>'state'='failed' then
     if payload->>'http'='451' and j.pending_pid is not null then
       if requested_domain is null then
         perform settle_allowance(sid,actor,op,'uncertain',0,null);
         update discovery_jobs set status=case when stopped then 'cancelled' else 'paused' end,
           last_error='RECONCILE_PROVIDER',lease_until=null where id=jid;
         return null;
       end if;
       insert into hunter_suppressions(domain) values(requested_domain) on conflict do nothing;
     end if;
     perform settle_allowance(sid,actor,op,'failed',0,(payload->>'cost')::numeric);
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
       exit when accepted>=u.reserved_units;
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
       if found then accepted:=accepted+1; end if;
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
       insert into hunter_requests(startup_id,operation,discovery_op,dispatched_domain) values(sid,case when pid is null then 'discover' else 'domain-search' end,op,case when pid is not null then lower(p.domain) end);
       update discovery_jobs set pending_op=op,pending_pid=pid where id=jid;
       return jsonb_build_object('kind',case when pid is null then 'discover' else 'domain-search' end,
         'op',op,'domain',lower(p.domain),'offset',j.page_offset,'limit',take);
     end if;
     problem:=result;
   end if;
 else raise exception 'Invalid action'; end if;
 update discovery_jobs set status='paused',last_error=problem,lease_until=null,lease_token=null where id=jid;
 return null;
end $$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 40 $$;
commit;
