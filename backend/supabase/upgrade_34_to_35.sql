begin;
do $$ begin if public.bluecode_schema_version() is distinct from 34 then raise exception 'Expected schema 34'; end if; end $$;
create function public.guard_allowance_identity() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
begin
 if (new.subscription_id,new.allowance_category,new.reserved_units,new.reserved_cost) is distinct from
 (old.subscription_id,old.allowance_category,old.reserved_units,old.reserved_cost) then
  raise exception 'Immutable allowance reservation' using errcode='23514';
 end if;
 return new;
end $$;
create trigger allowance_identity before update on public.usage_events
 for each row when (old.allowance_category is not null) execute function public.guard_allowance_identity();
revoke all on function public.guard_allowance_identity() from public,anon,authenticated;
create or replace function public.reserve_allowance(sid uuid, actor uuid, op text, category text, amount integer, estimate numeric) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; p plans; used bigint; emails bigint; costs numeric; unknowns bigint; cap integer; k text; t timestamptz;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 if op is null or length(btrim(op)) not between 1 and 200 or amount is null or amount<0 or estimate is null or estimate<0 or estimate>99999999.99 or estimate<>round(estimate,2) or category is null or category not in ('prospects','qualified','dm','initial','first','second','reply','ai') or (category='ai' and amount<>0) or (category<>'ai' and amount=0) then raise exception 'Invalid reservation' using errcode='22023'; end if;
 if exists(select 1 from usage_events where startup_id=sid and operation_key=op) then return 'duplicate'; end if;
 t:=clock_timestamp();
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=t and ends_at>t for update;
 if not found then return 'SUBSCRIPTION_REQUIRED'; end if;
 select * into strict p from plans where code=sub.plan_code;
 cap:=case category when 'prospects' then p.max_prospects when 'qualified' then p.max_qualified_leads when 'dm' then p.max_dm_searches when 'initial' then p.max_initial_emails when 'first' then p.max_first_follow_ups when 'second' then p.max_second_follow_ups when 'reply' then p.max_emails else 0 end;
 select coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end) filter(where allowance_category=category),0),
 coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end) filter(where allowance_category in ('initial','first','second','reply')),0),
 coalesce(sum(case when outcome in ('pending','uncertain') then greatest(reserved_cost,coalesce(cost_inr,0)) else cost_inr end),0),
 count(*) filter(where outcome in ('confirmed','failed') and cost_inr is null)
 into used,emails,costs,unknowns from usage_events where startup_id=sid and subscription_id=sub.id;
 if used+amount>cap or (category in ('initial','first','second','reply') and emails+amount>p.max_emails) then return 'ALLOWANCE_EXHAUSTED'; end if;
 if unknowns>0 or costs+estimate>p.api_cost_cap_inr then return 'SERVICE_LIMIT_REACHED'; end if;
 k:=case category when 'prospects' then 'ai_prospect' when 'qualified' then 'ai_evaluation' when 'dm' then 'dm_search' when 'initial' then 'email_sent' when 'reply' then 'email_sent' when 'ai' then 'email_draft' else 'follow_up' end;
 insert into usage_events(startup_id,user_id,kind,units,operation_key,outcome,subscription_id,allowance_category,reserved_units,reserved_cost) values(sid,actor,k,0,op,'pending',sub.id,category,amount,estimate);
 return 'reserved';
end $$;
create or replace function public.founder_allowance_usage(sid uuid, actor uuid) returns jsonb
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; p plans; result jsonb; t timestamptz;
begin
 if not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 t:=clock_timestamp();
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=t and ends_at>t and exists(select 1 from startups where id=sid and status='active');
 if not found then return jsonb_build_object('active',false,'categories','[]'::jsonb); end if;
 select * into strict p from plans where code=sub.plan_code;
 select jsonb_agg(jsonb_build_object('category',c.name,'limit',c.cap,'consumed',u.used,'reserved',u.held,'remaining',greatest(0,least(c.cap-u.used-u.held,case when c.name in ('initial','first','second','reply') then p.max_emails-tot.used else c.cap end))) order by c.name) into result
 from (values ('prospects',p.max_prospects),('qualified',p.max_qualified_leads),('dm',p.max_dm_searches),('initial',p.max_initial_emails),('first',p.max_first_follow_ups),('second',p.max_second_follow_ups),('reply',p.max_emails),('emails',p.max_emails)) c(name,cap)
 cross join lateral (select coalesce(sum(units),0) used,coalesce(sum(reserved_units) filter(where outcome in ('pending','uncertain')),0) held from usage_events where startup_id=sid and subscription_id=sub.id and (allowance_category=c.name or (c.name='emails' and allowance_category in ('initial','first','second','reply')))) u
 cross join lateral (select coalesce(sum(case when outcome in ('pending','uncertain') then reserved_units else units end),0) used from usage_events where startup_id=sid and subscription_id=sub.id and allowance_category in ('initial','first','second','reply')) tot;
 return jsonb_build_object('active',true,'subscriptionId',sub.id,'periodStart',sub.started_at,'periodEnd',sub.ends_at,'categories',result);
end $$;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 35 $$;
commit;
