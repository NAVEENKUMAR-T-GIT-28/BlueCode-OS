-- Synthetic PostgreSQL integration fixture. Run on a disposable database.
begin;
do $test$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); u uuid := gen_random_uuid(); d uuid;
  upload jsonb := '{"id":"document-one","name":"one.txt","type":"text/plain","category":"Company Profile","size":1,"dataUrl":"data:text/plain;base64,QQ=="}';
begin
  insert into startups(id,company_name) values(a,'Test A'),(b,'Test B');
  insert into users(id,startup_id,name,email,password_hash) values(u,a,'Founder','test@example.invalid','unused');
  perform founder_save_profile(a,u,'{"designation":"Founder"}','{"website":"https://example.invalid"}','{"campaignCompletion":false}',
    jsonb_build_array(jsonb_build_object('op','add','document',upload)));
  select id into strict d from documents where startup_id=a and client_ref='document-one';
  perform founder_save_profile(a,u,'{"mobileNumber":"123"}','{"product":"Service"}','{}','[]');
  if not exists(select 1 from users where id=u and designation='Founder' and mobile_number='123' and not (notification_preferences->>'campaignCompletion')::boolean)
    or not exists(select 1 from startups where id=a and ui#>>'{profile,website}'='https://example.invalid') then raise exception 'partial save lost fields'; end if;
  update startups set ui=jsonb_set(ui,'{profile,website}','"https://legacy.invalid"') where id=a;
  if not exists(select 1 from startups where id=a and website='https://legacy.invalid') then raise exception 'legacy write diverged';end if;
  perform founder_save_profile(a,u,'{}','{}','{}',jsonb_build_array(jsonb_build_object('op','replace','id',d,'document',upload||'{"name":"two.txt"}')));
  if not exists(select 1 from documents where id=d and client_ref='document-one' and name='two.txt') then raise exception 'document lost identity';end if;
  begin
    perform founder_save_profile(b,u,'{}','{"companyName":"wrong"}','{}','[]');
    raise exception 'foreign tenant accepted';
  exception when no_data_found then null; end;
  perform founder_save_profile(a,u,'{}','{}','{}',jsonb_build_array(jsonb_build_object('op','remove','id',d)));
  if exists(select 1 from documents where id=d) then raise exception 'remove failed';end if;
end $test$;
rollback;
