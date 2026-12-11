-- Disposable fixture. All changes roll back.
begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
  p uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  o uuid:=gen_random_uuid(); other_o uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); good uuid:=gen_random_uuid();
  m uuid:=gen_random_uuid(); n uuid:=gen_random_uuid(); t uuid:=gen_random_uuid();
begin
  insert into startups(id) values(a),(b);
  insert into users(id,startup_id,name,email,password_hash) values(u,a,'One',u||'@example.test','fixture'),(v,b,'Two',v||'@example.test','fixture');
  insert into usage_events(startup_id,user_id,kind) values(a,u,'email_draft');
  insert into activities(startup_id,user_id,title) values(a,u,'fixture');
  insert into legal_acceptances(startup_id,user_id,document_id,document_title,document_version,accepted,session_id)
    values(a,u,'terms','fixture','test',true,gen_random_uuid());
  insert into prospects(id,startup_id,company) values(p,a,'A'),(other,a,'A2'),(q,b,'B');
  insert into decision_makers(id,startup_id,prospect_id,name) values(c,a,other,'Other'),(good,a,p,'Matching');
  insert into outreach(id,startup_id,prospect_id,decision_maker_id) values(o,a,p,good),(other_o,b,q,null);
  insert into mail_messages(id,startup_id,request_key,outreach_id,sender,recipient,subject)
    values(m,a,'m',o,'a','b','fixture'),(n,b,'n',other_o,'b','a','fixture');
  insert into followup_sequences(startup_id,outreach_id,original_id,original_sent_at,first_body,final_body) values(a,o,m,now(),'fixture','fixture');
  insert into campaign_templates(id,startup_id,founder_id,cycle,subject,body) values(t,a,u,now(),'fixture','fixture');
  insert into campaign_deliveries(template_id,prospect_id) values(t,p);
  begin
    update usage_events set user_id=v where startup_id=a;
    raise exception 'Expected foreign_key_violation: update usage_events set user_id=v where startup_id=a';
  exception when foreign_key_violation then null; end;
  begin
    update activities set user_id=v where startup_id=a;
    raise exception 'Expected foreign_key_violation: update activities set user_id=v where startup_id=a';
  exception when foreign_key_violation then null; end;
  begin
    update legal_acceptances set user_id=v where startup_id=a;
    raise exception 'Expected foreign_key_violation: update legal_acceptances set user_id=v where startup_id=a';
  exception when foreign_key_violation then null; end;
  begin
    update campaign_templates set founder_id=v where id=t;
    raise exception 'Expected foreign_key_violation: update campaign_templates set founder_id=v where id=t';
  exception when foreign_key_violation then null; end;
  begin
    update campaign_deliveries set prospect_id=q where template_id=t;
    raise exception 'Expected foreign_key_violation: update campaign_deliveries set prospect_id=q where template_id=t';
  exception when foreign_key_violation then null; end;
  begin
    update outreach set decision_maker_id=c where id=o;
    raise exception 'Expected foreign_key_violation: update outreach set decision_maker_id=c where id=o';
  exception when foreign_key_violation then null; end;
  begin
    update followup_sequences set original_id=n where original_id=m;
    raise exception 'Expected foreign_key_violation: update followup_sequences set original_id=n where original_id=m';
  exception when foreign_key_violation then null; end;
  begin
    update usage_events set units=-1 where startup_id=a;
    raise exception 'Expected check_violation: update usage_events set units=-1 where startup_id=a';
  exception when check_violation then null; end;
  begin
    update usage_events set cost_inr=-1 where startup_id=a;
    raise exception 'Expected check_violation: update usage_events set cost_inr=-1 where startup_id=a';
  exception when check_violation then null; end;
  begin
    update plans set max_icps=-1 where code='starter';
    raise exception 'Expected negative plan limit rejection';
  exception when check_violation then null; end;
  delete from decision_makers where id=good;
  if not exists(select from outreach where id=o and decision_maker_id is null and startup_id=a) then raise exception 'contact deletion'; end if;
  delete from outreach where id=o;
  if exists(select from followup_sequences where original_id=m) or not exists(select from mail_messages where id=m and outreach_id is null) then raise exception 'outreach deletion'; end if;
  update prospects set source='hunter', data_expires_at=now()-interval '1 day' where id=p;
  perform public.purge_expired_provider_data();
  if exists(select from prospects where id=p) or exists(select from campaign_deliveries where template_id=t)
     or not exists(select from prospects where id=other) then raise exception 'Provider retention cascade'; end if;
  insert into campaign_deliveries(template_id,prospect_id) values(t,other);
  delete from campaign_templates where id=t;
  if exists(select from campaign_deliveries where template_id=t) then raise exception 'template deletion'; end if;
  delete from users where id=u;
  if exists(select from legal_acceptances where user_id=u)
    or not exists(select from usage_events where startup_id=a and user_id is null)
    or not exists(select from activities where startup_id=a and user_id is null) then raise exception 'actor deletion'; end if;
end $$;
rollback;
