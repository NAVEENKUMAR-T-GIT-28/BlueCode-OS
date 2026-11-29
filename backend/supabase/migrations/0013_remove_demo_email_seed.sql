begin;

-- Remove only the workspace's known sample outreach records; real outreach and
-- Gmail-tracked messages are preserved. Replies cascade from their outreach row.
delete from public.outreach o
using public.startups s
where s.id = o.startup_id
  and s.company_name = 'BlueCode OS Demo'
  and o.client_ref in (
    'o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7', 'o8', 'o9',
    'o10', 'o11', 'o12', 'o13', 'o14', 'o15',
    'demo-stage-1', 'demo-stage-2', 'demo-stage-3', 'demo-stage-4',
    'demo-stage-5', 'demo-stage-6', 'demo-stage-7'
  );

delete from public.activities a
using public.startups s
where s.id = a.startup_id
  and s.company_name = 'BlueCode OS Demo'
  and a.title = 'Outreach draft created'
  and a.detail = 'Founder review required before any real sending.';

-- This legacy table held only simulated provider sends and is no longer used.
drop table if exists public.mock_mail_events;

commit;
