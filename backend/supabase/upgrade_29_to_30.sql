begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 29 then raise exception 'Expected schema 29'; end if; end $$;
alter table public.usage_events drop constraint usage_events_allowance_category_check,
 add constraint usage_events_allowance_category_check check(allowance_category in ('prospects','qualified','dm','initial','first','second','reply','ai'));
create or replace function public.reserve_allowance(sid uuid, actor uuid, op text, category text, amount integer, estimate numeric) returns text
language plpgsql set search_path=pg_catalog,public,pg_temp as $$
declare sub subscriptions; p plans; used bigint; emails bigint; costs numeric; unknowns bigint; cap integer; k text;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 if op is null or length(btrim(op)) not between 1 and 200 or amount is null or amount<0 or estimate is null or estimate<0 or estimate>99999999.99 or estimate<>round(estimate,2) or category is null or category not in ('prospects','qualified','dm','initial','first','second','reply','ai') or (category='ai' and amount<>0) or (category<>'ai' and amount=0) then raise exception 'Invalid reservation' using errcode='22023'; end if;
 if exists(select 1 from usage_events where startup_id=sid and operation_key=op) then return 'duplicate'; end if;
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=clock_timestamp() and ends_at>clock_timestamp() for update;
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
declare sub subscriptions; p plans; result jsonb;
begin
 if not exists(select 1 from users where id=actor and startup_id=sid) then raise exception 'Denied' using errcode='42501'; end if;
 select * into sub from subscriptions where startup_id=sid and status in ('active','trialing') and started_at<=now() and ends_at>now();
 if not found then return jsonb_build_object('active',false,'categories','[]'::jsonb); end if;
 select * into strict p from plans where code=sub.plan_code;
 select jsonb_agg(jsonb_build_object('category',c.name,'limit',c.cap,'consumed',u.used,'reserved',u.held,'remaining',greatest(0,c.cap-u.used-u.held)) order by c.name) into result
 from (values ('prospects',p.max_prospects),('qualified',p.max_qualified_leads),('dm',p.max_dm_searches),('initial',p.max_initial_emails),('first',p.max_first_follow_ups),('second',p.max_second_follow_ups),('emails',p.max_emails)) c(name,cap)
 cross join lateral (select coalesce(sum(units),0) used,coalesce(sum(reserved_units) filter(where outcome in ('pending','uncertain')),0) held from usage_events where startup_id=sid and subscription_id=sub.id and (allowance_category=c.name or (c.name='emails' and allowance_category in ('initial','first','second','reply')))) u;
 return jsonb_build_object('active',true,'periodStart',sub.started_at,'periodEnd',sub.ends_at,'categories',result);
end $$;
revoke all on function public.reserve_allowance(uuid,uuid,text,text,integer,numeric),public.settle_allowance(uuid,uuid,text,text,integer,numeric),public.founder_allowance_usage(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_allowance(uuid,uuid,text,text,integer,numeric),public.settle_allowance(uuid,uuid,text,text,integer,numeric),public.founder_allowance_usage(uuid,uuid) to service_role;
create function public.conversation_dispatch(sid uuid, actor uuid, mid uuid, action text, payload jsonb)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare parent mail_messages; msg mail_messages; op text:='reply:'||mid; result text;
begin
 perform 1 from startups where id=sid for update;
 if not found or not exists(select from users where id=actor and startup_id=sid and role='owner') then raise exception 'Denied'; end if;
 if action='claim' then
  select * into strict parent from mail_messages where startup_id=sid and id=(payload->>'parent')::uuid and submission='SUBMITTED' and thread_id is not null for update;
  if payload->'confirm' is distinct from 'true'::jsonb or coalesce(length(trim(payload->>'body')),0) not between 1 and 20000
   or parent.recipient is distinct from payload->>'recipient' or parent.sender is distinct from payload->>'sender'
   or not exists(select from mail_observations where message_id=parent.id and event_key=payload->>'eventKey' and kind='REPLIED' and reply_header=payload->>'header')
   or exists(select from hunter_suppressions where domain=lower(split_part(parent.recipient,'@',2)))
   or exists(select from mail_observations x join mail_messages m on m.id=x.message_id where m.startup_id=sid and lower(m.recipient)=lower(parent.recipient)
    and (x.kind in ('BOUNCED','ADDRESS_NOT_FOUND') or (x.kind='REPLIED' and x.excerpt~*'(unsubscribe|remove me|stop emailing|do not contact)')))
   then return 'blocked'; end if;
  perform 1 from mailbox_connections where startup_id=sid and provider='google' and connected and not reauth_required and email=parent.sender and gmail_refresh_cipher=payload->>'cipher' for update;
  if not found then return 'blocked'; end if;
  -- A reload can issue a fresh request ID. Serialize under the workspace lock
  -- and require reconciliation before a second reply in this thread.
  if exists(select from mail_messages x where x.startup_id=sid and x.thread_id=parent.thread_id
    and x.id<>mid and x.submission in ('SENDING','DELIVERY_UNKNOWN')) then return 'blocked'; end if;
  result:=reserve_allowance(sid,actor,op,'reply',1,(payload->>'estimate')::numeric);
  if result<>'reserved' then return result; end if;
  insert into mail_messages(id,startup_id,outreach_id,request_key,tracking_token,sender,recipient,subject,body,links,thread_id,in_reply_to,internet_message_id)
   values(mid,sid,parent.outreach_id,op,(payload->>'token')::uuid,parent.sender,parent.recipient,payload->>'subject',payload->>'body',payload->'links',parent.thread_id,payload->>'header','<'||mid||'@'||split_part(parent.sender,'@',2)||'>');
  return 'claimed';
 end if;
 select * into strict msg from mail_messages where startup_id=sid and request_key=op and id=mid for update;
 if action='confirmed' then
  if nullif(trim(payload->>'gmail_id'),'') is null or payload->>'thread_id' is distinct from msg.thread_id or
    (msg.gmail_id is not null and msg.gmail_id<>payload->>'gmail_id') then return 'blocked'; end if;
 elsif action='failed' then
  if coalesce(payload->>'proof','') not in ('before_dispatch','provider_rejection') then return 'blocked'; end if;
 elsif action is distinct from 'uncertain' then return 'blocked'; end if;
 result:=settle_allowance(sid,actor,op,action,case when action='confirmed' then 1 else 0 end,(payload->>'cost')::numeric);
 if result='settled' then
  update mail_messages set submission=case action when 'confirmed' then 'SUBMITTED' when 'failed' then 'SEND_FAILED' else 'DELIVERY_UNKNOWN' end,
   gmail_id=case when action='confirmed' then payload->>'gmail_id' end,accepted_at=case when action='confirmed' then clock_timestamp() end where id=mid;
 end if;
 return result;
end $$;
revoke all on function public.conversation_dispatch(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.conversation_dispatch(uuid,uuid,uuid,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 30 $$;
commit;
