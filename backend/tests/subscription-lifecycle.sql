begin;
set local plpgsql.check_asserts=on;
do $$ begin
 if current_database() not in ('upgrade_test','fresh_test') or session_user<>'bc03_local' or inet_server_addr() is distinct from '127.0.0.1'::inet then raise exception 'Disposable local fixture required'; end if;
end $$;
set local role service_role;
do $$
declare a uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); r subscriptions; s subscriptions; ref text:='fixture:'||a;
begin
 assert bluecode_schema_version()=41;
 assert not has_function_privilege('anon','public.activate_paid_period(uuid,uuid,text,text)','execute');
 assert not has_function_privilege('authenticated','public.activate_paid_period(uuid,uuid,text,text)','execute');
 insert into startups(id,company_name) values(a,'Lifecycle fixture');
 insert into users(id,startup_id,name,email,password_hash) values(u,a,'Fixture',u||'@example.invalid','unused');
 r:=activate_paid_period(a,u,'starter',ref);
 assert r.status='active' and r.ends_at=((r.started_at at time zone 'UTC')+interval '1 month') at time zone 'UTC';
 s:=activate_paid_period(a,u,'starter',ref); assert s.id=r.id;
 begin perform activate_paid_period(a,u,'growth',ref||':2'); raise exception 'Overlap accepted' using errcode='XX000'; exception when raise_exception then assert sqlerrm='Existing subscription period'; end;
 s:=cancel_founder_subscription(a,u); assert s.status='active' and s.cancel_at_period_end and s.ends_at=r.ends_at;
 update subscriptions set started_at=clock_timestamp()-interval '2 months',ends_at=clock_timestamp()-interval '1 month' where id=r.id;
 s:=activate_paid_period(a,u,'growth',ref||':2'); assert s.id<>r.id and s.plan_code='growth';
 assert (select status from subscriptions where id=r.id)='expired';
 assert (select count(*) from subscriptions where startup_id=a)=2;
end $$;
rollback;
