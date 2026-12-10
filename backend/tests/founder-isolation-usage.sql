begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); used record;
begin
  insert into startups(id) values(a),(b);
  insert into prospects(id,startup_id,company) values(p,a,'Synthetic');
  begin
    insert into prospect_signals(startup_id,prospect_id,signal_type,description) values(b,p,'trigger','Synthetic');
    raise exception 'Signal tenant constraint missing';
  exception when foreign_key_violation then null; end;
  begin
    insert into decision_makers(startup_id,prospect_id,name) values(b,p,'Synthetic');
    raise exception 'Contact tenant constraint missing';
  exception when foreign_key_violation then null; end;
  insert into usage_events(startup_id,kind,units,cost_inr,created_at) values
    (a,'email_draft',2,0.30,now()),(a,'email_draft',3,0.45,now()),
    (b,'email_draft',8,1,now()),(a,'email_draft',10,3,now()-interval '20 days');
  select * into strict used from founder_usage(a,now()-interval '5 days',null);
  if used.units<>5 or used.cost<>0.75 then raise exception 'Incorrect metering'; end if;
end $$;
-- Exercise RLS independently of grants, within this fixture transaction.
grant select on prospects to anon;
insert into startups(id) values('00000000-0000-4000-8000-000000000002');
insert into prospects(startup_id,company) values('00000000-0000-4000-8000-000000000002','RLS fixture');
set local role anon;
do $$ begin
  if exists(select 1 from prospects) then raise exception 'RLS exposed prospect rows'; end if;
end $$;
reset role;
rollback;
