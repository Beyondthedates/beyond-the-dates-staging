begin;
-- Fictional accounts/devices only; no provider calls. Changes and queue inserts roll back.
do $$ declare k text; u uuid; d uuid; begin
 foreach k in array array['owner','other'] loop
  u:=gen_random_uuid(); insert into auth.users(id,email,email_confirmed_at,is_anonymous) values(u,u||'@example.invalid',now(),false);
  perform set_config('qa.'||k,u::text,true);
 end loop;
 foreach k in array array['a','b','c'] loop
  d:=gen_random_uuid();
  insert into public.devices(serial_number,product_type,public_id,status,activation_code_hash,activation_code_expires_at)
  values('TEST-'||d,'dove',d,'unclaimed',extensions.crypt('TEST-'||d,extensions.gen_salt('bf')),now()+interval '1 hour');
  perform set_config('qa.dev_'||k,d::text,true);
 end loop;
 perform set_config('qa.agreements',((select jsonb_object_agg(agreement_type||'_version',version) from public.legal_agreement_versions where is_active)||
 '{"terms_accepted":true,"privacy_acknowledged":true,"preservation_accepted":true,"liability_accepted":true,"backup_acknowledged":true}'::jsonb)::text,true);
end $$;
set local role authenticated;
do $$ declare k text; d uuid; m uuid; a jsonb:=current_setting('qa.agreements')::jsonb; begin
 foreach k in array array['a','b','c'] loop
  perform set_config('request.jwt.claim.sub',current_setting(case when k='c' then 'qa.other' else 'qa.owner' end),true);
  d:=current_setting('qa.dev_'||k)::uuid;
  m:=(public.activate_device(d,'TEST-'||d,'V123 Fictional '||k,a)->>'memorial_id')::uuid;
  if m is null then raise exception 'fixture activation';end if;
  perform set_config('qa.mid_'||k,m::text,true);

 end loop;
end $$;
reset role;
do $$ declare k text; m uuid; u uuid; d uuid; begin
 foreach k in array array['a','b','c'] loop
  m:=current_setting('qa.mid_'||k)::uuid;d:=current_setting('qa.dev_'||k)::uuid;
  u:=current_setting(case when k='c' then 'qa.other' else 'qa.owner' end)::uuid;
  insert into public.memorial_public_settings(memorial_id,allow_candles) values(m,true) on conflict(memorial_id) do update set allow_candles=true;
  insert into public.family_notification_preferences(user_id,event_type,email_enabled,push_enabled)
    values(u,0,false,false) on conflict(user_id,event_type) do update set email_enabled=false,push_enabled=false;
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform public.set_memorial_publication(m,true);
  if public.submit_memorial_visitor_activity_v2(d,'candle','Fictional visitor '||k,'','') is not true then raise exception 'candle not recorded';end if;
  if (select count(*) from public.family_notifications where memorial_id=m and user_id=u and event_type=0)<>1 then raise exception 'candle destination';end if;
  if exists(select from public.staging_push_queue q join public.family_notifications n on n.id=q.notification_id where n.memorial_id=m and n.event_type=0) then raise exception 'opt-out queue';end if;
 end loop;
end $$;
set local role authenticated;
do $$ declare a uuid:=current_setting('qa.mid_a')::uuid;b uuid:=current_setting('qa.mid_b')::uuid;c uuid:=current_setting('qa.mid_c')::uuid;k uuid;begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 if (select count(*) from public.family_notifications where memorial_id in(a,b) and event_type=0)<>2 or exists(select from public.family_notifications where memorial_id=c) then raise exception 'account scope';end if;
 foreach k in array array[a,b] loop
  if (public.list_memorial_visitor_activity(k)->>'candle_count')::int<>1 then raise exception 'profile activity mismatch';end if;
 end loop;
 update public.family_notifications set read_at=now() where memorial_id=a and event_type=0;
 if not exists(select from public.family_notifications where memorial_id=b and event_type=0 and read_at is null) then raise exception 'read status affected second profile';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 if exists(select from public.family_notifications where memorial_id in(a,b)) or not exists(select from public.family_notifications where memorial_id=c and event_type=0 and read_at is null) then raise exception 'other owner isolation';end if;
end $$;
reset role;
select 'PASS V123 multiple memorials, candle destinations, opt-out, account isolation, activity and independent read status' as result;
rollback;
