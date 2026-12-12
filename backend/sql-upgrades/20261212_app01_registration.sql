-- APP-01. Apply after the existing registration schema. Existing rows retain their recorded terms.
begin;

alter table public.legal_acceptances
  drop constraint legal_acceptances_document_id_check,
  add constraint legal_acceptances_document_id_check check (document_id in ('terms', 'privacy', 'ai', 'email', 'billing'));

create or replace function public.register_startup_user(
  p_name text,
  p_email text,
  p_password_hash text,
  p_trial_ends_at timestamptz,
  p_legal_consents jsonb default '[]'::jsonb,
  p_ip text default null,
  p_user_agent text default null
) returns setof users
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_startup_id uuid;
  v_user users%rowtype;
  v_session_id uuid := gen_random_uuid();
  v_count integer;
begin
  if jsonb_typeof(p_legal_consents) is distinct from 'array' then
    raise exception 'Legal consents must be an array' using errcode = '22023';
  end if;

  -- Mirrors backend/src/modules/auth/currentAgreements.js. Legacy rows remain valid history.
  select count(distinct doc.id) into v_count
  from jsonb_array_elements(p_legal_consents) as items(consent)
  join (values
    ('terms', 'Platform Terms, Acceptable Use & AI Usage Agreement', '1.0', '9b0fa370a341acded1aa45633a320d1ab5f3cbe870bf5bc3647b89bf3e261c8d'),
    ('privacy', 'Privacy Notice, Data Processing & Data Retention Agreement', '2026-12-02', 'cc8a35625914cf834cb492972f7ef3bc317b7ad3368b5aa8c43aba52f365f187'),
    ('email', 'Email Outreach Authorisation & Customer Declaration', '2026-12-02', 'e3e3f4dae5639a09b85c6722580758238ae1ce7987ca8bc5fb9da5a86e8ee594'),
    ('billing', 'Subscription, Billing, Cancellation, Refund & Third-Party Service Policy', '2026-12-02', '63dba098adc230af625cb27e4940f591f0fcee78b0b5298237fbfb708f6c78f4')
  ) as doc(id,title,version,sha256) on consent->>'documentId' = doc.id
    and consent->>'documentTitle' = doc.title
    and consent->'version' = to_jsonb(doc.version)
  where consent->'accepted' = 'true'::jsonb
    and (not (consent ? 'sha256') or consent->>'sha256' = doc.sha256)
    and consent ?& array['openedAt','readAt','acceptedAt']
    and consent->>'acceptedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$'
    and isfinite((consent->>'acceptedAt')::timestamptz)
    and not exists (
      select from (values (consent->'openedAt'), (consent->'readAt')) as stamp(value)
      where value <> 'null'::jsonb and not (
        jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]+)?)?Z$'
      )
    );
  if jsonb_array_length(p_legal_consents) <> 4 or v_count <> 4 then
    raise exception 'All current legal agreements must be accepted' using errcode = '22023';
  end if;

  insert into startups default values returning id into v_startup_id;

  insert into users (startup_id, name, email, password_hash, role)
  values (v_startup_id, trim(p_name), lower(trim(p_email)), p_password_hash, 'owner')
  returning * into v_user;

  insert into subscriptions (startup_id, plan_code, status, ends_at)
  values (v_startup_id, 'trial', 'trialing', p_trial_ends_at);

  insert into mailbox_connections (startup_id, provider)
  values (v_startup_id, 'google'), (v_startup_id, 'microsoft');

  insert into legal_acceptances (
    startup_id, user_id, document_id, document_title, document_version,
    accepted, opened_at, read_at, accepted_at, ip, user_agent, session_id
  )
  select v_startup_id, v_user.id, consent->>'documentId',
    consent->>'documentTitle',
    consent->>'version', true,
    nullif(consent->>'openedAt', '')::timestamptz,
    nullif(consent->>'readAt', '')::timestamptz,
    now(), nullif(p_ip, '')::inet, left(p_user_agent, 1000), v_session_id
  from jsonb_array_elements(p_legal_consents) as items(consent);

  return next v_user;
  return;
end;
$$;

commit;
