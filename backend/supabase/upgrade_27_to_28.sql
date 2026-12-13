begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 27 then raise exception 'Expected schema 27'; end if; end $$;
-- Email operations use the central allowance ledger. A dispatch claim is never reclaimed.
alter table public.usage_events add column email_operation jsonb,
 add constraint email_operation_kind check(email_operation is null or
 (allowance_category in ('initial','first','second') and reserved_units=1 and jsonb_typeof(email_operation)='object'));
create unique index one_email_dispatch on public.usage_events(startup_id)
 where email_operation ? 'claim' and outcome in ('pending','uncertain');
create function public.email_accounting(sid uuid, actor uuid, revision_id uuid, action text, details jsonb default '{}')
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
 op text:='mail:'||revision_id::text;
 e usage_events; d outreach_draft_revisions; result text; category text;
begin
 perform 1 from startups where id=sid for update;
 if not found or revision_id is null or not exists(select from users where id=actor and startup_id=sid and role='owner')
 then raise exception 'Denied' using errcode='42501'; end if;
 select * into e from usage_events where startup_id=sid and operation_key=op and user_id=actor for update;
 if action='reserve' and e.id is not null then return 'duplicate'; end if;
 if action in ('reserve','claim') then
  select * into d from outreach_draft_revisions where startup_id=sid and id=revision_id and approved_by=actor and approved_at is not null for update;
  if not found or exists(select from outreach_draft_revisions where startup_id=sid and outreach_id=d.outreach_id and stage=d.stage and revision>d.revision)
   or not exists(select from outreach where startup_id=sid and id=d.outreach_id and draft_provider is not null and lower(draft_provider)<>'mock')
   then return 'NOT_APPROVED'; end if;
  category:=(array['initial','first','second'])[d.stage+1];
  if action='reserve' then
   if details->>'estimate' is null then return 'COST_BOUND_REQUIRED'; end if;
   result:=reserve_allowance(sid,actor,op,category,1,(details->>'estimate')::numeric);
   if result='reserved' then
    update usage_events set email_operation=jsonb_build_object('revision',revision_id,'hash',d.content_hash,'recipient',d.recipient)
     where startup_id=sid and operation_key=op;
   end if;
   return result;
  end if;
  if e.outcome is distinct from 'pending' or e.email_operation is null or e.email_operation ? 'claim'
    or e.allowance_category<>category or e.email_operation->>'hash' is distinct from d.content_hash
    or e.email_operation->>'recipient' is distinct from d.recipient then return 'blocked'; end if;
  perform 1 from subscriptions where startup_id=sid and id=e.subscription_id and status in ('active','trialing')
   and started_at<=clock_timestamp() and ends_at>clock_timestamp() for update;
  if not found or not exists(select from startups where id=sid and status='active') then return 'SUBSCRIPTION_REQUIRED'; end if;
  if exists(select from usage_events where startup_id=sid and email_operation ? 'claim' and outcome in ('pending','uncertain')) then return 'busy'; end if;
  if details->>'claim' is null then return 'blocked'; end if;
  update usage_events set email_operation=email_operation||jsonb_build_object('claim',(details->>'claim')::uuid,'dispatch_at',clock_timestamp()) where id=e.id;
  return 'claimed';
 end if;
 if e.email_operation is null or action is null then return 'blocked'; end if;
 if action='cancel' then
  if e.email_operation ? 'claim' then return 'blocked'; end if;
  return settle_allowance(sid,actor,op,'failed',0,0);
 end if;
 if e.email_operation->>'claim' is null or e.email_operation->>'claim' is distinct from details->>'claim' then return 'blocked'; end if;
 if action='uncertain' and e.outcome='uncertain' then return 'duplicate'; end if;
 if action='confirmed' then
  if nullif(btrim(details->>'gmail_id'),'') is null or nullif(btrim(details->>'thread_id'),'') is null then return 'blocked'; end if;
  if e.outcome='confirmed' and (e.email_operation->>'gmail_id',e.email_operation->>'thread_id') is distinct from (details->>'gmail_id',details->>'thread_id') then return 'blocked'; end if;
 elsif action='failed' then
  if (details->>'proof') is null or details->>'proof' not in ('before_dispatch','provider_rejection') then return 'blocked'; end if;
 elsif action<>'uncertain' then return 'blocked'; end if;
 result:=settle_allowance(sid,actor,op,action,case when action='confirmed' then 1 else 0 end,(details->>'cost')::numeric);
 if result='settled' then
  update usage_events set email_operation=email_operation||jsonb_strip_nulls(jsonb_build_object('gmail_id',details->>'gmail_id','thread_id',details->>'thread_id','proof',details->>'proof')) where id=e.id;
 end if;
 return result;
end $$;
revoke all on function public.email_accounting(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.email_accounting(uuid,uuid,uuid,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 28 $$;
commit;
