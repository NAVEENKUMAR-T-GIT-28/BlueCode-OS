begin;
alter table followup_sequences add column review_until timestamptz, add column parent_message_header text;
-- Previously an unapproved draft could wait indefinitely without a scheduled date.
update followup_sequences set next_at=now() where status='due' and next_at is null;
create index followup_sequences_deadline on followup_sequences(available_at)
 where status in ('new','waiting','due');

create or replace function claim_due_followup() returns setof followup_sequences language sql set search_path=public,pg_temp as $$
 with candidate as (
 select id from followup_sequences where status in ('new','waiting','due') and next_at<=now()
 and (retry_at is null or retry_at<=now()) and (lease_until is null or lease_until<=now())
 order by next_at,id limit 1 for update skip locked
 )
 update followup_sequences s set lease_id=gen_random_uuid(), lease_until=now()+interval '3 minutes'
 from candidate where s.id=candidate.id returning s.*
$$;

commit;
