begin;
-- One automation per real Gmail outreach. Legacy follow_ups remain historical records.
create table followup_sequences (
 id uuid primary key default gen_random_uuid(),
 startup_id uuid not null,
 outreach_id uuid not null unique,
 original_id uuid not null references mail_messages(id) on delete cascade,
 original_sent_at timestamptz not null,
 stage smallint not null default 1 check (stage between 1 and 3),
 status text not null default 'new' check (status in ('new','waiting','due','paused','cancelled','replied','completed_no_reply')),
 approved boolean not null default false,
 first_body text not null, final_body text not null,
 first_sent_at timestamptz, second_sent_at timestamptz,
 next_at timestamptz, retry_at timestamptz, lease_until timestamptz, lease_id uuid,
 available_at timestamptz generated always as (greatest(next_at,retry_at,lease_until)) stored,
 last_error text, history jsonb not null default '[]',
 foreign key(outreach_id,startup_id) references outreach(id,startup_id) on delete cascade
);
alter table followup_sequences enable row level security;
revoke all on followup_sequences from public,anon,authenticated;
grant select,insert,update,delete on followup_sequences to service_role;
create index followup_sequences_queue on followup_sequences(startup_id,stage,status,next_at);
create index followup_sequences_work on followup_sequences(next_at) where status in ('new','waiting','due');

create function followup_history() returns trigger language plpgsql as $$
begin
 if tg_op='INSERT' or (old.status,old.stage,old.approved) is distinct from (new.status,new.stage,new.approved) then
  new.history := new.history || jsonb_build_array(jsonb_build_object('at',now(),'status',new.status,'stage',new.stage,'approved',new.approved));
 end if;
 return new;
end $$;
create trigger followup_history before insert or update on followup_sequences for each row execute function followup_history();

create function queue_gmail_followup(mid uuid, submitted timestamptz) returns void language sql set search_path=public,pg_temp as $$
 insert into followup_sequences(startup_id,outreach_id,original_id,original_sent_at,next_at,first_body,final_body)
 select m.startup_id,o.id,m.id,submitted,submitted,
 'Hello, I wanted to follow up on my earlier email about ' || p.company || '. Would a brief conversation be useful?',
 'Hello, one final follow-up on my earlier note about ' || p.company || '. If the timing is not right, I will leave it here. Thank you for your time.'
 from mail_messages m join outreach o on o.id=m.outreach_id and o.startup_id=m.startup_id
 join prospects p on p.id=o.prospect_id
 where m.id=mid and m.submission='SUBMITTED' and m.thread_id is not null and m.gmail_id is not null and m.request_key='outreach:'||o.id
 and not exists(select from follow_ups f where f.outreach_id=o.id and f.status in ('sent','recorded','cancelled'))
 and not exists(select from outreach_replies r where r.outreach_id=o.id)
 on conflict(outreach_id) do nothing
$$;
revoke all on function queue_gmail_followup(uuid,timestamptz) from public,anon,authenticated;
grant execute on function queue_gmail_followup(uuid,timestamptz) to service_role;
create function queue_submitted_outreach() returns trigger language plpgsql as $$
begin perform public.queue_gmail_followup(new.id,now()); return new; end $$;
create trigger followup_start after update of submission on mail_messages for each row
 when (new.submission='SUBMITTED' and old.submission <> new.submission)
 execute function queue_submitted_outreach();
select queue_gmail_followup(m.id,coalesce(o.sent_at,m.created_at)) from mail_messages m
 join outreach o on o.id=m.outreach_id where m.submission='SUBMITTED' and lower(o.status)='sent';

create function stop_followup_observation() returns trigger language plpgsql as $$
begin
 update public.followup_sequences s set status=case when new.kind='REPLIED' then 'replied' else 'cancelled' end,
 next_at=null,lease_id=null,lease_until=null,last_error=null
 from public.mail_messages m where m.id=new.message_id and s.outreach_id=m.outreach_id
 and s.status in ('new','waiting','due','paused');
 return new;
end $$;
create trigger followup_stop after insert on mail_observations for each row
 when (new.kind in ('REPLIED','BOUNCED','ADDRESS_NOT_FOUND')) execute function stop_followup_observation();

create function claim_due_followup() returns setof followup_sequences language sql set search_path=public,pg_temp as $$
 with candidate as (
 select id from followup_sequences where status in ('new','waiting','due') and next_at<=now()
 and (retry_at is null or retry_at<=now()) and (lease_until is null or lease_until<=now())
 and (status<>'due' or approved) order by next_at,id limit 1 for update skip locked
 )
 update followup_sequences s set lease_id=gen_random_uuid(), lease_until=now()+interval '3 minutes'
 from candidate where s.id=candidate.id returning s.*
$$;
revoke all on function claim_due_followup() from public,anon,authenticated;
grant execute on function claim_due_followup() to service_role;
-- The lease and the message reservation must still describe the same approved stage.
create function reserve_followup_message(sequence_id uuid, lease uuid, payload jsonb)
returns void language plpgsql set search_path=public,pg_temp as $$
declare job followup_sequences;
begin
 select * into strict job from followup_sequences where id=sequence_id and lease_id=lease
 and lease_until>now() and approved and status in ('waiting','due') and stage in (1,2) for update;
 if payload->>'request_key' <> 'followup:'||job.outreach_id||':'||job.stage then
   raise exception 'Follow-up stage changed'; end if;
 insert into mail_messages(id,startup_id,outreach_id,request_key,tracking_token,sender,recipient,subject,links)
 values((payload->>'id')::uuid,job.startup_id,job.outreach_id,payload->>'request_key',
 (payload->>'tracking_token')::uuid,payload->>'sender',payload->>'recipient',payload->>'subject',payload->'links');
end $$;
revoke all on function reserve_followup_message(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function reserve_followup_message(uuid,uuid,jsonb) to service_role;
commit;
