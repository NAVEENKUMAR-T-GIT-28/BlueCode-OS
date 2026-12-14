-- Controlled Domain Search: separate provider results from metering and reconcile verified charges.
begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 45 then raise exception 'Expected schema 45'; end if; end $$;
create or replace function public.controlled_domain_search(sid uuid,actor uuid,pid uuid,eid uuid,target_domain text,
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
       and (credits=1 or (credits=0 and (payload->>'returned'='0' or payload->>'billingSource'='header')))
       and payload->>'state'='confirmed' and jsonb_typeof(payload->'items')='array'
       and jsonb_array_length(payload->'items')<=least(3,(payload->>'returned')::int) then state:='confirmed';
     elsif code in (400,401,403,422,429,451) and payload->>'state'='failed' then state:='failed'; end if;
   end if;
 end if;
 if state='uncertain' then amount:=null; end if;
 result:=public.settle_allowance(sid,actor,op,state,case when state='confirmed' then 1 else 0 end,amount);
 if result is distinct from 'settled' then raise exception 'Settlement conflict'; end if;
 contacts:=0;
 -- A verified page can be used once even when repeat-query billing is unknown.
 -- Keep the BC07 and global holds until independent billing evidence arrives.
 if (state='confirmed' or (state='uncertain' and code=200 and payload->>'state'='confirmed'
      and payload->>'billingSource'='unmetered' and payload->>'unit'=policy->>'unit'
      and payload->'credits'='null'::jsonb and payload->>'returned' ~ '^([1-9]|10)$'
      and jsonb_typeof(payload->'items')='array'
      and jsonb_array_length(payload->'items')<=least(3,(payload->>'returned')::int)))
    and valid is true and observation_start+interval '30 days'>clock_timestamp() then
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
 if payload->>'billingSource' in ('header','empty','unmetered') then
   answer:=answer||jsonb_build_object('returned',payload->'returned','available',payload->'available',
     'approximate',payload->'approximate','billingSource',payload->>'billingSource');
 end if;
 update public.hunter_requests set http_status=code,reported_credits=credits,credit_unit=payload->>'unit',
   dm_receipt_hash=digest,dm_result=answer where id=h.id;
 return answer;
end $$;
revoke all on function public.controlled_domain_search(uuid,uuid,uuid,uuid,text,jsonb,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.controlled_domain_search(uuid,uuid,uuid,uuid,text,jsonb,uuid,jsonb) to service_role;

-- Owner-only record of an independently verified one-credit dashboard debit.
create table public.hunter_dm_reconciliations(
 operation_key text primary key, startup_id uuid not null, domain text not null, requested_at timestamptz not null,
 evidence_ref text not null unique, balance_before integer not null, balance_after integer not null,
 previous_result jsonb not null, receipt_hash bytea not null, provider_period uuid,
 internal_inr numeric not null, recorded_by name not null default current_user,
 login_role name not null default session_user, recorded_at timestamptz not null default clock_timestamp(),
 check(balance_after>=0 and balance_before>balance_after and balance_before-balance_after=1)
);
alter table public.hunter_dm_reconciliations enable row level security;
revoke all on public.hunter_dm_reconciliations from public,anon,authenticated,service_role;
create trigger immutable_dm_reconciliations before update or delete or truncate on public.hunter_dm_reconciliations
 for each statement execute function public.guard_hunter_period_history();

create function public.reconcile_hunter_dm_debit(sid uuid,op text,target_domain text,requested timestamptz,
 evidence text,prior_balance integer,remaining integer) returns text
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare h public.hunter_requests; u public.usage_events; c public.hunter_credit_reservations;
 a public.hunter_dm_reconciliations; amount numeric;
begin
 if current_user<>pg_get_userbyid((select relowner from pg_class where oid='public.hunter_dm_reconciliations'::regclass))
 then raise exception 'Owner required' using errcode='42501'; end if;
 if (length(btrim(evidence)) between 8 and 256 and evidence=btrim(evidence)
     and remaining>=0 and prior_balance::bigint-remaining=1) is not true then raise exception 'Invalid debit evidence'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_domain,1));
 perform public.lock_ai_domains(target_domain);
 perform 1 from public.startups where id=sid for update;
 select * into strict h from public.hunter_requests where startup_id=sid and discovery_op=op
    and operation='domain-search' and dispatched_domain=target_domain and requested_at=requested
    and discovery_op='hunter:dm:'||dm_evaluation and dm_ticket_hash is not null and dm_receipt_hash is not null
    and dm_reserved_credits=1 and http_status=200 for update;
 select * into a from public.hunter_dm_reconciliations where operation_key=op;
 if found then
   if (a.startup_id,a.domain,a.requested_at,a.evidence_ref,a.balance_before,a.balance_after,a.receipt_hash)
      is distinct from (sid,target_domain,requested,evidence,prior_balance,remaining,h.dm_receipt_hash)
   then raise exception 'Debit evidence conflict'; end if;
   return 'duplicate';
 end if;
 select * into strict u from public.usage_events where startup_id=sid and operation_key=op and allowance_category='dm'
    and outcome='uncertain' and units=0 and reserved_units=1 and cost_inr is null for update;
 select * into strict c from public.hunter_credit_reservations where startup_id=sid and operation_key=op and state='held' for update;
 amount:=(h.dm_policy->>'rate')::numeric;
 if (h.dm_result->>'status'='uncertain' and h.reported_credits is null
    and amount>0 and amount=round(amount,2) and amount<=u.reserved_cost
    and u.reserved_cost=(h.dm_policy->>'maxInr')::numeric) is not true then raise exception 'Ineligible debit'; end if;
 insert into public.hunter_dm_reconciliations(operation_key,startup_id,domain,requested_at,evidence_ref,
   balance_before,balance_after,previous_result,receipt_hash,provider_period,internal_inr)
 values(op,sid,target_domain,requested,evidence,prior_balance,remaining,h.dm_result,h.dm_receipt_hash,c.period_id,amount);
 if public.settle_allowance(sid,u.user_id,op,'confirmed',1,amount) is distinct from 'settled'
 then raise exception 'Debit settlement conflict'; end if;
 -- Keep the original receipt hash. Never replay dispatch or recreate contacts.
 update public.hunter_requests set reported_credits=1,credit_unit=h.dm_policy->>'unit',
   dm_result=h.dm_result||jsonb_build_object('status','confirmed','billingSource','dashboard',
     'issue',case when h.dm_result->>'billingSource'='unmetered' then h.dm_result->>'issue' else 'RESPONSE_UNAVAILABLE' end)
 where id=h.id;
 if not exists(select from public.hunter_credit_reservations where startup_id=sid and operation_key=op and state='spent')
 then raise exception 'Provider debit not settled'; end if;
 return 'reconciled';
end $$;
revoke all on function public.reconcile_hunter_dm_debit(uuid,text,text,timestamptz,text,integer,integer)
 from public,anon,authenticated,service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,pg_temp as $$ select 46 $$;
notify pgrst,'reload schema';
commit;
