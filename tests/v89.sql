begin;
-- Read-only safety assertions plus transient fixtures. No changes survive this transaction.
do $$ declare m record; use_json jsonb; expected bigint; begin
 if exists(select from pg_class where relnamespace in ('public'::regnamespace,'btd_commerce_test'::regnamespace) and relkind='r' and (not relrowsecurity or has_table_privilege('anon',oid,'INSERT,UPDATE,DELETE') or (relnamespace='btd_commerce_test'::regnamespace and has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')))) then raise exception 'client privileges';end if;
 if exists(select from storage.buckets where public) then raise exception 'bucket visibility';end if;
 if exists(select from pg_proc where pronamespace in ('public'::regnamespace,'btd_commerce_test'::regnamespace) and prosecdef and (proconfig is null or prosrc ~* 'raw_user_meta_data|user_metadata')) then raise exception 'function audit';end if;
 if not exists(select from btd_commerce_test.payment_integration_gate where singleton and environment='staging' and provider is null and not live_enabled and not sandbox_enabled) then raise exception 'provider';end if;
 if exists(select from btd_commerce_test.orders where coalesce(actual_charge_cents,0)<>0) or exists(select from btd_commerce_test.preservation_events where actual_charge_cents<>0) or exists(select from btd_commerce_test.outbox where state<>'preview_only' or recipient<>'customer@example.invalid') then raise exception 'payment or delivery';end if;
 if exists(select from public.storage_plans s full join btd_commerce_test.plans p on p.code=s.id where s.is_active is distinct from true or s.annual_price_cents is distinct from p.annual_cents or s.one_time_price_cents is distinct from p.upgrade_cents) then raise exception 'catalog discrepancy';end if;
 if exists(select from public.memorial_gallery g left join storage.objects o on o.name=g.object_path and o.bucket_id=case g.media_type when 'photo' then 'memorial-media' when 'video' then 'memorial-videos' else 'memorial-audio' end where o.id is null or (o.metadata->>'size')::bigint is distinct from g.file_size_bytes) then raise exception 'gallery mismatch';end if;
 if exists(select from storage.objects o where bucket_id like 'memorial-%' and not exists(select from public.memorial_gallery g where g.object_path=o.name) and not exists(select from public.memorials prof where prof.profile_photo_path=o.name) and not exists(select from public.memorial_family_members rel where rel.photo_object_path=o.name)) then raise exception 'orphaned object';end if;
 for m in select id,owner_id from public.memorials loop
  perform set_config('request.jwt.claim.sub',m.owner_id::text,true);
  use_json:=public.get_my_gallery_storage(m.id);
  select coalesce(sum((metadata->>'size')::bigint),0) into expected from storage.objects where bucket_id in ('memorial-media','memorial-audio','memorial-videos') and split_part(name,'/',1)=m.id::text;
  if (use_json->>'used_bytes')::bigint is distinct from expected then raise exception 'storage sum';end if;
 end loop;
end $$;
-- Reconstitute the owner export into empty session-local tables and compare every projected row.
do $$ declare doc jsonb; t text; match boolean; begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from btd_commerce_test.staff limit 1),true);
 doc:=public.btd82_security('backup');
 if doc->>'mode' is distinct from 'simulation_only' or doc ?| array['auth','memorials','vault'] then raise exception 'scope';end if;
 foreach t in array array['products','plans','orders','lines','inventory','renewals','outbox','events','finance_entries','support_cases','support_case_events','preservation_accounts','preservation_events','management_permissions','management_audit','rehearsal_links','replacement_fulfillments'] loop
  if jsonb_typeof(doc->t) is distinct from 'array' then raise exception 'export missing %',t;end if;
  execute format('create temporary table %I on commit drop as select * from jsonb_populate_recordset(null::btd_commerce_test.%I,$1)', 'qa_'||t,t) using doc->t;
  execute format('select not exists ((select * from pg_temp.%1$I except all select * from btd_commerce_test.%2$I) union all (select * from btd_commerce_test.%2$I except all select * from pg_temp.%1$I))','qa_'||t,t) into match;
  if not match then raise exception 'restore mismatch %',t;end if;
 end loop;
end $$;
do $$ declare u uuid:=gen_random_uuid(); m uuid; n uuid; begin
 insert into auth.users(id,email,email_confirmed_at,is_anonymous,email_change_confirm_status) values(u,u||'@example.invalid',now(),false,0);
 insert into public.memorials(owner_id,full_name) values(u,'Fixture') returning id into m;
 insert into public.family_notification_preferences(user_id,event_type,email_enabled,push_enabled) values(u,0,true,true) on conflict(user_id,event_type) do update set email_enabled=true,push_enabled=true;
 insert into public.family_notifications(user_id,memorial_id,title,body,event_type) values(u,m,'Fixture','Fixture',0) returning id into n;
 if not exists(select from public.staging_email_queue where notification_id=n) or not exists(select from public.staging_push_queue where notification_id=n) or not public.staging_push_eligible_v727(n) or not exists(select from public.staging_email_recipient_v73(n)) then raise exception 'opt in';end if;
 update public.family_notification_preferences set email_enabled=false,push_enabled=false where user_id=u;
 if public.staging_push_eligible_v727(n) or exists(select from public.staging_email_recipient_v73(n)) then raise exception 'late opt out';end if;
 insert into public.family_notifications(user_id,memorial_id,title,body,event_type) values(u,m,'Fixture','Fixture',0) returning id into n;
 if exists(select from public.staging_email_queue where notification_id=n) or exists(select from public.staging_push_queue where notification_id=n) then raise exception 'opt out';end if;
 perform set_config('qa.staff_owner',(select user_id::text from btd_commerce_test.staff limit 1),true);
 perform set_config('qa.scoped',u::text,true);
end $$;
set local role authenticated;
do $$ declare s text; f text; granted text; enabled boolean; begin
 foreach s in array array['support','finance','preservation'] loop
  granted:=case s when 'support' then 'btd80_support' when 'finance' then 'btd79_finance' else 'btd81_preservation' end;
  foreach enabled in array array[true,false] loop
   perform set_config('request.jwt.claim.sub',current_setting('qa.staff_owner'),true);
   perform public.btd82_security('permission',jsonb_build_object('user_id',current_setting('qa.scoped'),'scope',s,'active',enabled,'acknowledged',true));
   perform set_config('request.jwt.claim.sub',current_setting('qa.scoped'),true);
   foreach f in array array['btd79_finance','btd80_support','btd81_preservation','btd74_console','btd82_security','btd83_readiness'] loop
    begin
     execute format('select public.%I(''snapshot'')',f);
     if not enabled or f<>granted then raise exception 'unexpected employee access %',f;end if;
    exception when insufficient_privilege then if enabled and f=granted then raise;end if;end;
   end loop;
  end loop;
 end loop;
end $$;
reset role;
select 'V89 role grant matrix, revocation, opt-in/out, 17-table temporary restore, gallery integrity, byte sums, payment controls' passed;
rollback;
