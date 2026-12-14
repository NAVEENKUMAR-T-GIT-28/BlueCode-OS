-- Phase 10A.8: one approved Domain Search. Never reclaim a dispatched lookup.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 43 then raise exception 'Expected schema 43'; end if; end $$;

-- Keep the original Hunter audit and BC07 ledger. Old requests have no controlled binding.
alter table public.hunter_requests
 add column dm_evaluation uuid,
 add column dm_reserved_credits smallint check(dm_reserved_credits=1),
 add column dm_ticket_hash bytea,
 add column dm_policy jsonb,
 add column dm_receipt_hash bytea,
 add column dm_result jsonb,
 add foreign key(dm_evaluation,startup_id) references public.prospect_evaluations(id,startup_id);
create unique index controlled_dm_once on public.hunter_requests(dispatched_domain) where dm_evaluation is not null;
create unique index controlled_dm_evaluation on public.hunter_requests(dm_evaluation) where dm_evaluation is not null;

-- BC07's generic invoker RPCs and direct API-role DML must not settle a controlled
-- operation independently of its receipt. Only the definer of the lookup writes these rows.
create function public.guard_controlled_dm() returns trigger
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if current_user in ('service_role','anon','authenticated') then
   if tg_table_name='hunter_requests' then
     if (tg_op<>'INSERT' and old.dm_evaluation is not null) or (tg_op<>'DELETE' and new.dm_evaluation is not null)
       then raise exception 'Controlled Hunter receipt required' using errcode='42501'; end if;
   elsif (tg_op<>'INSERT' and old.operation_key like 'hunter:dm:%') or (tg_op<>'DELETE' and new.operation_key like 'hunter:dm:%')
     then raise exception 'Controlled Hunter receipt required' using errcode='42501';
   end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.guard_controlled_dm() from public,anon,authenticated,service_role;
create trigger guard_controlled_dm before insert or update or delete on public.hunter_requests
 for each row execute function public.guard_controlled_dm();
create trigger guard_controlled_dm before insert or update or delete on public.usage_events
 for each row execute function public.guard_controlled_dm();
revoke truncate on public.hunter_requests from public,anon,authenticated,service_role;

create function public.controlled_domain_search(sid uuid,actor uuid,pid uuid,eid uuid,target_domain text,
 policy jsonb, ticket uuid default null, payload jsonb default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare h public.hunter_requests; e public.prospect_evaluations; p public.prospects; i public.icps;
 j public.discovery_jobs; u public.usage_events; jid uuid; roles text[]; cid uuid; contacts int; v jsonb;
 op text:='hunter:dm:'||eid; result text; valid boolean; observation_start timestamptz;
 secret uuid; amount numeric; credits numeric; state text; digest bytea; answer jsonb; code integer;
begin
 if target_domain is null or target_domain !~ '^[a-z0-9.-]+[.][a-z]{2,63}$' or length(target_domain)>253
    or (payload is null)<>(ticket is null) then raise exception 'Invalid request'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_domain,1));
 perform public.lock_ai_domains(target_domain);
 perform 1 from public.startups where id=sid for update;
 if not found or not exists(select from public.users where startup_id=sid and id=actor and role='owner' for share)
 then raise exception 'Denied' using errcode='42501'; end if;
 select * into e from public.prospect_evaluations where startup_id=sid and prospect_id=pid and id=eid for share;
 if not found then raise exception 'Denied' using errcode='42501'; end if;
 select * into h from public.hunter_requests where startup_id=sid and discovery_op=op for update;
 if found then
   if h.dm_evaluation is distinct from eid or h.dispatched_domain is distinct from target_domain
      or h.dm_policy is distinct from policy then raise exception 'Request conflict'; end if;
   select * into strict u from public.usage_events where startup_id=sid and user_id=actor and operation_key=op and allowance_category='dm' for update;
   if payload is null then return coalesce(h.dm_result,'{"status":"uncertain"}'::jsonb); end if;
   if h.dm_ticket_hash is distinct from sha256(uuid_send(ticket)) or payload->>'op' is distinct from op
      then raise exception 'Wrong receipt'; end if;
   digest:=sha256(convert_to(payload::text,'UTF8'));
   if h.dm_result is not null then
     if h.dm_receipt_hash is distinct from digest then raise exception 'Receipt conflict'; end if;
     return h.dm_result;
   end if;
   if u.outcome<>'pending' then raise exception 'Already settled'; end if;
 elsif payload is not null then raise exception 'Missing reservation';
 elsif exists(select from public.hunter_requests where dm_evaluation is not null and dispatched_domain=target_domain)
   then return '{"status":"locked"}';
 end if;

 jid:=coalesce(e.discovery_job_id,(e.criteria_snapshot->>'originalJob')::uuid);
 select * into j from public.discovery_jobs where id=jid and startup_id=sid and founder_id=actor and icp_id=e.icp_id for share;
 select * into i from public.icps where id=e.icp_id and startup_id=sid for share;
 select * into p from public.prospects where id=pid and startup_id=sid for update;
 select array_agg(r) into roles from unnest(i.roles) r
   where lower(btrim(r)) in ('founder','ceo','hr manager');
 valid:=j.id is not null and j.status in ('partial','completed') and not j.stopped and j.pending_op is null
   and i.is_approved and i.approved_at=i.updated_at and i.approved_at=e.icp_revision
   and e.status='qualified' and e.qualification_blocked_reason is null
   and (e.mode='full' or (e.mode='icp_fit_only' and e.exact_fit_score>=70 and e.final_score is null))
   and lower(p.domain)=target_domain and (p.data_expires_at is null or p.data_expires_at>clock_timestamp())
   and cardinality(roles)>0
   and exists(select from public.startups where id=sid and status='active' and onboarding_completed_at is not null)
   and exists(select from public.subscriptions where startup_id=sid and status in ('active','trialing')
      and started_at<=clock_timestamp() and ends_at>clock_timestamp() for share)
   and not exists(select from public.prospect_evaluations x where x.startup_id=sid and x.prospect_id=pid
      and x.icp_id=i.id and x.id<>eid and x.created_at>=e.created_at)
   and not exists(select from public.hunter_suppressions where domain=target_domain)
   and not exists(select from public.outreach_restrictions r where r.startup_id=sid and r.domain=target_domain and r.state='suppressed')
   and exists(select from public.discovery_items d where d.startup_id=sid and d.job_id=jid and d.prospect_id=pid
      and not d.dm_done and cardinality(d.contact_ids)=0 and d.observation->>'domain'=target_domain
      and d.observed_at+interval '30 days'>clock_timestamp() for update);
 if payload is null then
   if valid is not true then return '{"status":"ineligible"}'; end if;
   if (policy->>'unit' ~ '^[A-Za-z0-9_.-]{1,48}$' and policy->>'rate' ~ '^[0-9]{1,8}([.][0-9]{1,8})?$'
      and policy->>'maxInr' ~ '^[0-9]{1,8}([.][0-9]{1,2})?$'
      and (policy->>'rate')::numeric>0 and (policy->>'maxInr')::numeric>=(policy->>'rate')::numeric) is not true
      then raise exception 'DM_COST_UNVERIFIED'; end if;
   result:=public.reserve_allowance(sid,actor,op,'dm',1,(policy->>'maxInr')::numeric);
   if result is distinct from 'reserved' then return jsonb_build_object('status',result); end if;
   secret:=gen_random_uuid();
   insert into public.hunter_requests(startup_id,operation,discovery_op,dispatched_domain,dm_evaluation,dm_reserved_credits,dm_ticket_hash,dm_policy)
    values(sid,'domain-search',op,target_domain,eid,1,sha256(uuid_send(secret)),policy);
   return jsonb_build_object('status','reserved','ticket',secret,'op',op,'roles',roles,'domain',target_domain);
 end if;

 observation_start:=h.requested_at;
 code:=(payload->>'http')::integer;
 state:='uncertain';
 if code=451 then
   insert into public.hunter_suppressions(domain) values(target_domain) on conflict do nothing;
 end if;
 if payload->>'unit'=policy->>'unit' and payload->>'credits' ~ '^[0-9]{1,9}([.][0-9]{1,8})?$' then
   credits:=(payload->>'credits')::numeric;
   amount:=credits*(policy->>'rate')::numeric;
   if credits in (0,1) and credits<=h.dm_reserved_credits and amount<=u.reserved_cost and amount=round(amount,2) then
     if code=200 and payload->>'returned' ~ '^([0-9]|10)$'
       and (credits=1 or (credits=0 and payload->>'returned'='0'))
       and payload->>'state'='confirmed' and jsonb_typeof(payload->'items')='array'
       and jsonb_array_length(payload->'items')<=least(3,(payload->>'returned')::int) then state:='confirmed';
     elsif code in (400,401,403,422,429,451) and payload->>'state'='failed' then state:='failed'; end if;
   end if;
 end if;
 if state='uncertain' then amount:=null; end if;
 result:=public.settle_allowance(sid,actor,op,state,case when state='confirmed' then 1 else 0 end,amount);
 if result is distinct from 'settled' then raise exception 'Settlement conflict'; end if;
 contacts:=0;
 if state='confirmed' and valid is true and observation_start+interval '30 days'>clock_timestamp() then
       for v in select value from jsonb_array_elements(payload->'items') loop
         if not exists(select from unnest(roles) r where lower(btrim(r))=lower(btrim(v->>'position'))) or nullif(btrim(v->>'name'),'') is null or v->>'email' is null
           or lower(v->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+$'
           or split_part(lower(v->>'email'),'@',2)<>target_domain then continue; end if;
         select id into cid from public.decision_makers where prospect_id=pid and startup_id=sid
           and lower(email)=lower(v->>'email') and lower(btrim(position))=lower(btrim(v->>'position'))
           and (data_expires_at is null or data_expires_at>clock_timestamp());
         if cid is null then
         select count(*) into contacts from public.decision_makers where prospect_id=pid;
         if contacts>=3 then continue; end if;
         insert into public.decision_makers(startup_id,prospect_id,name,first_name,last_name,email,position,department,seniority,
           is_decision_maker,is_primary,confidence,verification,provenance,linkedin_url,data_expires_at)
         values(sid,pid,v->>'name',v->>'first',v->>'last',v->>'email',v->>'position',v->>'department',v->>'seniority',
           true,(v->>'primary')::boolean and not exists(select from public.decision_makers where prospect_id=pid and is_primary),
           (v->>'confidence')::integer,v->>'verification','Hunter',v->>'linkedin',observation_start+interval '30 days')
         on conflict do nothing returning id into cid;
         end if;
         if cid is not null then
           update public.discovery_items set contact_ids=array_append(contact_ids,cid),
             preferred_id=case when (v->>'primary')::boolean then cid else preferred_id end
             where job_id=jid and prospect_id=pid and not (cid=any(contact_ids)) and cardinality(contact_ids)<3;
         end if;
       end loop;

   update public.discovery_items set dm_done=true,issue=payload->>'issue'
    where startup_id=sid and job_id=jid and prospect_id=pid returning cardinality(contact_ids) into strict contacts;
 end if;
 answer:=jsonb_build_object('status',case when state='confirmed' and valid is not true then 'stale' else state end,
    'count',contacts,'issue',payload->>'issue');
 update public.hunter_requests set http_status=code,reported_credits=credits,credit_unit=payload->>'unit',
   dm_receipt_hash=digest,dm_result=answer where id=h.id;
 return answer;
end $$;
revoke all on function public.controlled_domain_search(uuid,uuid,uuid,uuid,text,jsonb,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.controlled_domain_search(uuid,uuid,uuid,uuid,text,jsonb,uuid,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 44 $$;
notify pgrst,'reload schema';
commit;
