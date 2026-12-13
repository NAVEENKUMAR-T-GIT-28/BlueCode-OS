begin;
set local search_path=pg_catalog,public,pg_temp;
do $$ begin if public.bluecode_schema_version() is distinct from 30 then raise exception 'Expected schema 30'; end if; end $$;
alter table public.followup_sequences add column revision_id uuid,
 add column send_revision uuid,add column sync_blocked boolean not null default false,
 add foreign key(revision_id,startup_id) references outreach_draft_revisions(id,startup_id),
 add foreign key(send_revision,startup_id) references outreach_draft_revisions(id,startup_id);

create function public.claim_due_followup() returns setof public.followup_sequences language sql security invoker
set search_path=pg_catalog,public,pg_temp as $$
 update followup_sequences set lease_id=gen_random_uuid(),lease_until=clock_timestamp()+interval '2 minutes'
 where id=(select id from followup_sequences where status in ('new','waiting','due') and next_at is not null
 and available_at<=clock_timestamp() order by available_at,id for update skip locked limit 1)
 returning *;
$$;

create function public.followup_action(sid uuid,actor uuid,seq uuid,action text,payload jsonb)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare s followup_sequences; m mail_messages; d outreach_draft_revisions; content text; result text;
begin
 perform 1 from startups where id=sid and status='active' for update;
 if not found or not exists(select from users where startup_id=sid and id=actor and role='owner') then raise exception 'Denied'; end if;
 select * into strict s from followup_sequences where startup_id=sid and id=seq for update;
 if s.stage is distinct from (payload->>'stage')::integer or s.revision_id is distinct from (payload->>'revisionId')::uuid
  or s.status not in ('new','waiting','due','paused') or s.lease_until>clock_timestamp() then return 'blocked'; end if;
 if action in ('pause','cancel') then
  if s.send_revision is not null and email_accounting(sid,actor,s.send_revision,'cancel')<>'settled' then return 'blocked'; end if;
  update followup_sequences set status=case action when 'pause' then 'paused' else 'cancelled' end,
    approved=false,send_revision=null,revision_id=null,lease_id=null,lease_until=null where id=seq;
  return action;
 end if;
 if action='resume' and s.status='paused' then
  update followup_sequences set status='waiting',next_at=greatest(next_at,clock_timestamp()),retry_at=null where id=seq;
  return action;
 end if;
 if s.stage>2 or s.status<>'due' or s.send_revision is not null or s.sync_blocked then return 'blocked'; end if;
 select * into strict m from mail_messages where id=s.original_id and startup_id=sid and submission='SUBMITTED';
 if action in ('edit','generate') then
  content:=trim(payload->>'body');
  if coalesce(length(content),0) not between 1 and 10000 then return 'blocked'; end if;
  if action='generate' and not exists(select from usage_events where startup_id=sid and user_id=actor and outcome='confirmed' and
    operation_key=payload->>'operationKey' and runtime_ai->>'workflow'='outreach.generate') then return 'blocked'; end if;
  insert into outreach_draft_revisions(startup_id,outreach_id,stage,revision,subject,recipient,body,content_hash,context_snapshot)
   select sid,s.outreach_id,s.stage,coalesce(max(revision),0)+1,m.subject,m.recipient,content,
    encode(sha256(convert_to(jsonb_build_array(m.subject,m.recipient,content)::text,'UTF8')),'hex'),
    jsonb_build_object('original',m.id,'operation',payload->>'operationKey')
   from outreach_draft_revisions where outreach_id=s.outreach_id and stage=s.stage returning * into d;
  update followup_sequences set revision_id=d.id,approved=false,first_body=case when stage=1 then content else first_body end,
   final_body=case when stage=2 then content else final_body end where id=seq;
  return action;
 end if;
 if s.revision_id is null then return 'blocked'; end if;
 if action='approve' and not s.approved then
  update outreach_draft_revisions set approved_by=actor,approved_at=clock_timestamp()
   where id=s.revision_id and stage=s.stage and outreach_id=s.outreach_id and approved_at is null;
  if not found then return 'blocked'; end if;
  update followup_sequences set approved=true where id=seq;
  return action;
 end if;
 if action='send' and s.approved and payload->'confirm'='true'::jsonb then
  result:=email_accounting(sid,actor,s.revision_id,'reserve',payload);
  if result<>'reserved' then return result; end if;
  update followup_sequences set send_revision=revision_id,next_at=clock_timestamp(),retry_at=null where id=seq;
  return action;
 end if;
 return 'blocked';
end $$;
revoke all on function public.claim_due_followup(),public.followup_action(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.claim_due_followup(),public.followup_action(uuid,uuid,uuid,text,jsonb) to service_role;
create function public.followup_dispatch(sid uuid,actor uuid,seq uuid,action text,payload jsonb)
returns text language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare s followup_sequences; d outreach_draft_revisions; m mail_messages; result text; mid uuid:=(payload->>'claim')::uuid;
begin
 perform 1 from startups where id=sid for update;
 select * into strict s from followup_sequences where id=seq and startup_id=sid for update;
 select * into strict m from mail_messages where id=s.original_id and startup_id=sid and submission='SUBMITTED';
 select * into strict d from outreach_draft_revisions where id=s.send_revision and startup_id=sid and outreach_id=s.outreach_id and stage=s.stage and approved_by=actor;
 if action='claim' then
  if s.status<>'due' or not s.approved or s.stage>2 or s.sync_blocked or s.lease_id is null or s.lease_id is distinct from (payload->>'lease')::uuid or s.lease_until<=clock_timestamp()
   or d.id is distinct from (payload->>'revision')::uuid or d.body is distinct from payload->>'body' or d.recipient<>m.recipient
   or m.thread_id is distinct from payload->>'thread' or m.sender is distinct from payload->>'sender'
   or exists(select from mail_messages x join mail_observations e on x.id=e.message_id where x.startup_id=sid and x.outreach_id=s.outreach_id and e.kind in ('REPLIED','ADDRESS_NOT_FOUND','BOUNCED'))
   or exists(select from hunter_suppressions where domain=lower(split_part(m.recipient,'@',2)))
   then return 'blocked'; end if;
  perform 1 from mailbox_connections where startup_id=sid and provider='google' and connected and not reauth_required and email=m.sender and gmail_refresh_cipher=payload->>'cipher' for update;
  if not found then return 'blocked'; end if;
  result:=email_accounting(sid,actor,d.id,'claim',payload);
  if result<>'claimed' then return result; end if;
  insert into mail_messages(id,startup_id,outreach_id,draft_revision_id,request_key,tracking_token,sender,recipient,subject,body,links,thread_id,in_reply_to,internet_message_id)
   values(mid,sid,s.outreach_id,d.id,'followup:'||s.outreach_id||':'||s.stage,(payload->>'token')::uuid,m.sender,m.recipient,m.subject,d.body,payload->'links',m.thread_id,payload->>'header','<'||mid||'@'||split_part(m.sender,'@',2)||'>');
  return result;
 end if;
 if action is null or action not in ('confirmed','uncertain','failed') or not exists(select from mail_messages where id=mid and draft_revision_id=d.id and startup_id=sid)
  or (action='confirmed' and payload->>'thread_id' is distinct from m.thread_id) then return 'blocked'; end if;
 result:=email_accounting(sid,actor,d.id,action,payload);
 if result='settled' then
  update mail_messages set submission=case action when 'confirmed' then 'SUBMITTED' when 'failed' then 'SEND_FAILED' else 'DELIVERY_UNKNOWN' end,
   gmail_id=case when action='confirmed' then payload->>'gmail_id' end,accepted_at=case when action='confirmed' then clock_timestamp() end where id=mid;
 end if;
 return result;
end $$;
revoke all on function public.followup_dispatch(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.followup_dispatch(uuid,uuid,uuid,text,jsonb) to service_role;
create or replace function public.bluecode_schema_version() returns integer language sql stable security invoker set search_path=pg_catalog,public,pg_temp as $$ select 31 $$;
commit;
