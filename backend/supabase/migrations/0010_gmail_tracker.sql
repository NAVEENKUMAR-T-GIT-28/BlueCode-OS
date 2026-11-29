begin;

alter table mailbox_connections add column gmail_refresh_cipher text;

create table mail_messages (
  id uuid primary key default gen_random_uuid(),
  startup_id uuid not null references startups(id) on delete cascade,
  request_key text not null,
  outreach_id uuid,
  sender text not null,
  recipient text not null,
  subject text not null,
  gmail_id text,
  thread_id text,
  next_check_at timestamptz not null default now(),
  tracking_token uuid not null unique default gen_random_uuid(),
  links jsonb not null default '[]',
  submission text not null default 'SENDING' check (submission in ('SENDING','SUBMITTED','SEND_FAILED','DELIVERY_UNKNOWN')),
  created_at timestamptz not null default now(),
  unique(startup_id, request_key),
  foreign key (outreach_id, startup_id) references outreach(id, startup_id) on delete set null (outreach_id)
);
create index mail_messages_recent on mail_messages(startup_id, created_at desc);

create table mail_observations (
  message_id uuid not null references mail_messages(id) on delete cascade,
  event_key text not null,
  kind text not null check (kind in ('OPENED','CLICKED','REPLIED','BOUNCED','ADDRESS_NOT_FOUND')),
  excerpt text,
  reply_header text,
  provider_message_id text,
  observed_at timestamptz not null default now(),
  primary key(message_id, event_key)
);
alter table mail_messages enable row level security;
alter table mail_observations enable row level security;
revoke all on mail_messages, mail_observations, mailbox_connections from public, anon, authenticated;
grant select, insert, update, delete on mail_messages, mail_observations, mailbox_connections to service_role;
-- Lease one due Gmail conversation so parallel API instances share the polling work.
alter table outreach_replies add column provider_message_id text;
create unique index outreach_replies_provider_message_key on outreach_replies(startup_id, provider_message_id);
create index mail_messages_due on mail_messages(next_check_at) where thread_id is not null;
create function claim_gmail_thread() returns jsonb
language sql volatile set search_path = public, pg_temp as $$
  with due as (
    select m.id from mail_messages m
    join mailbox_connections c on c.startup_id=m.startup_id and c.provider='google' and c.connected and c.email=m.sender
    join startups s on s.id=m.startup_id and s.status='active'
    where m.thread_id is not null and m.next_check_at <= now() and m.created_at >= now() - interval '30 days'
    order by m.next_check_at, m.id limit 1 for update of m skip locked
  ), leased as (
    update mail_messages m set next_check_at=now()+interval '15 minutes' from due where m.id=due.id returning m.*
  ) select to_jsonb(leased) from leased
$$;
revoke all on function claim_gmail_thread() from public, anon, authenticated;
grant execute on function claim_gmail_thread() to service_role;
create or replace function bluecode_schema_version() returns integer
language sql stable security definer set search_path = public, pg_temp as $$ select 10 $$;
commit;
