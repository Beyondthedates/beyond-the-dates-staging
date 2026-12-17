begin;
-- Only transient users and generated identifiers. No HTTP requests or Storage writes.
do $$ declare k text; u uuid; d uuid:=gen_random_uuid(); begin
 foreach k in array array['owner','member','other'] loop
  u:=gen_random_uuid();
  insert into auth.users(id,email,email_confirmed_at,is_anonymous) values(u,u::text||'@example.invalid',case when k<>'other' then now() end,false);
  perform set_config('qa.'||k,u::text,true);
 end loop;
 perform set_config('qa.device',d::text,true);
 insert into public.devices(serial_number,product_type,public_id,status,activation_code_hash,activation_code_expires_at)
 values('TEST-'||d,'dove',d,'unclaimed',extensions.crypt('TEST-'||d,extensions.gen_salt('bf')),now()+interval '1 hour');
 perform set_config('qa.agreements',((select jsonb_object_agg(agreement_type||'_version',version) from public.legal_agreement_versions where is_active)||
 '{"terms_accepted":true,"privacy_acknowledged":true,"preservation_accepted":true,"liability_accepted":true,"backup_acknowledged":true}'::jsonb)::text,true);
end $$;
set local role authenticated;
do $$ declare d uuid:=current_setting('qa.device')::uuid; a jsonb:=current_setting('qa.agreements')::jsonb; x jsonb; m uuid; begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 if public.activate_device(d,'TEST-'||d,'Fixture',a)->>'success' is distinct from 'false' then raise exception 'unconfirmed';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 if public.activate_device(d,'TEST-'||d,'Fixture','{}')->>'success' is distinct from 'false' then raise exception 'agreements';end if;
 x:=public.activate_device(d,'TEST-'||d,'Fixture',a);m:=(x->>'memorial_id')::uuid;
 if m is null or public.get_memorial_access_role(m) is distinct from 'owner' then raise exception 'activation';end if;
 if public.activate_device(d,'TEST-'||d,'Fixture',a)->>'success' is distinct from 'false' then raise exception 'reuse';end if;
 perform set_config('qa.mid',m::text,true);
 perform public.save_life_story(m,'Fixture story');
 perform public.save_burial_location(m,'Test Garden','Fictional','Row B',34.1,-88.7,false);
 insert into public.memorial_timeline(memorial_id,title,event_year,date_precision) values(m,'Graduation',1970,'year');
 insert into public.memorial_family_members(memorial_id,full_name) values(m,'Private relative');
 if (public.get_my_gallery_storage(m)->>'used_bytes')::int is distinct from 0 then raise exception 'empty storage';end if;
end $$;

reset role;
-- Six linked devices, a separate memorial, then calendar boundaries and privacy.
do $$ declare m uuid:=current_setting('qa.mid')::uuid;u uuid:=current_setting('qa.owner')::uuid;
 t date:=btd_commerce_test.v90_today(); cid uuid; other uuid; d uuid; y int; n int; orig date; seen int; before_count bigint;
begin
 select id,due_on into strict cid,orig from btd_commerce_test.v90_cycles where memorial_id=m;
 if orig<>(t+interval '1 year')::date then raise exception 'initial term';end if;
 perform set_config('qa.cid',cid::text,true);
 perform set_config('qa.staff',(select user_id::text from btd_commerce_test.staff limit 1),true);
 for y in 1..5 loop
  d:=gen_random_uuid();
  insert into public.devices(serial_number,public_id,product_type,status,owner_id,activation_code_hash,activated_at,activation_code_used_at,memorial_id)
  values('TEST-'||d,d,'dove','claimed',u,extensions.crypt('TEST-'||d,extensions.gen_salt('bf')),now()+interval '1 day',now(),m);
 end loop;
 if (select count(*) from btd_commerce_test.v90_book where memorial_id=m and devices=6 and due_on=orig and annual_cents=1000 and plan_code='500MB')<>1
 or (select storage_limit_bytes from public.storage_plans where id='500MB')<>524288000 then raise exception 'six device pool';end if;
 insert into public.memorials(owner_id,full_name,storage_plan_id) values(u,'Separate fixture','1GB') returning id into other;
 d:=gen_random_uuid();
 insert into public.devices(serial_number,public_id,product_type,status,owner_id,activation_code_hash,activated_at,activation_code_used_at,memorial_id)
 values('TEST-'||d,d,'dove','claimed',u,extensions.crypt('TEST-'||d,extensions.gen_salt('bf')),now(),now(),other);
 if (select sum(annual_cents) from btd_commerce_test.v90_book where owner_id=u)<>2500 then raise exception 'independent plan';end if;
 select count(*) into before_count from public.staging_email_queue;
 if btd_commerce_test.v90_queue(orig-31,cid)<>0 or btd_commerce_test.v90_queue(orig-30,cid)<>1 then raise exception 'default opt out';end if;
 perform public.btd90_preservation('preferences',jsonb_build_object('cycle_id',cid,'email',true,'push',true));
 foreach y in array array[30,7,0,-14,-30,-90] loop
  n:=btd_commerce_test.v90_queue(orig-y,cid);
  if n<>(case when y=30 then 2 else 3 end) or btd_commerce_test.v90_queue(orig-y,cid)<>0 then raise exception 'milestone/retry %',y;end if;
 end loop;
 if (select count(*) from btd_commerce_test.v90_previews where cycle_id=cid and state='preview_only')<>18
 or (select count(*) from public.staging_email_queue)<>before_count then raise exception 'preview isolation';end if;
 if btd_commerce_test.v90_status(orig,null,orig+90)<>'grace' or btd_commerce_test.v90_status(orig,null,orig+91)<>'uploads_paused'
 or btd_commerce_test.v90_window(-13) is not null or btd_commerce_test.v90_window(6)<>'week'
 or btd_commerce_test.v90_status(orig,null,orig-31)<>'current' then raise exception 'day boundary';end if;
 update btd_commerce_test.v90_cycles set started_on=t-456,due_on=t-91 where id=cid;
 insert into public.memorial_public_settings(memorial_id,show_biography,show_photographs,show_videos,show_voice_recordings,show_family_tree,show_timeline,allow_candles,allow_visitor_memories)
 values(m,false,true,true,true,true,true,true,true) on conflict do nothing;
 perform public.set_memorial_publication(m,true);
 update btd_commerce_test.v90_cycles set due_on=t-90 where id=cid;
 if public.get_public_memorial(current_setting('qa.device')::uuid) is null or btd_commerce_test.v91_suspended(m) then raise exception 'day 90 blocked';end if;
 perform btd_commerce_test.v90_queue(t,cid);
 if not exists(select from btd_commerce_test.v90_previews where cycle_id=cid and milestone='late90' and body like '%tomorrow%') then raise exception 'day 90 warning';end if;
 update btd_commerce_test.v90_cycles set due_on=t-91 where id=cid;
 for d in select public_id from public.devices where memorial_id=m loop
  if public.get_public_memorial(d) is not null or public.get_public_memorial_media(d)<>'[]'::jsonb
   or public.get_public_memorial_family_tree(d) is not null or public.get_public_memorial_activity(d) is not null
   or exists(select from public.authorize_public_memorial_cover(d)) or exists(select from public.authorize_public_memorial_media(d))
   or not exists(select from public.lookup_device(d) where portal_status='suspended' and memorial_public_id is null)
   then raise exception 'suspended data leak';end if;
  begin perform public.submit_memorial_visitor_activity_v2(d,'candle','Example','','');raise exception 'candle permitted' using errcode='XX000';
   exception when raise_exception then if sqlerrm<>'Memorial unavailable' then raise;end if;end;
 end loop;
 if btd_commerce_test.v90_tick()<0 or btd_commerce_test.v90_tick()<>0 then raise exception 'daily retry';end if;
 if (select count(*) from btd_commerce_test.v90_previews where cycle_id=cid and milestone='suspended' and body like '%temporarily suspended%')<>3 then raise exception 'suspension notices';end if;
 if exists(select from public.staging_push_queue q join public.family_notifications n on q.notification_id=n.id where n.memorial_id=m) then raise exception 'unexpected push';end if;
end $$;
set local role authenticated;
do $$ declare m uuid:=current_setting('qa.mid')::uuid; cid uuid:=current_setting('qa.cid')::uuid;
 d uuid:=current_setting('qa.device')::uuid; packet jsonb:=jsonb_build_object('device',d); res jsonb;begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 res:=public.btd90_preservation('mine');
 if jsonb_array_length(res->'accounts')<>2 or res->'accounts'->0->>'state' is distinct from 'uploads_paused'
 or public.btd90_preservation('scan',packet)->>'notice' is distinct from 'true' or public.btd90_portrait_allowed(m) then raise exception 'ownership/banner';end if;
 if public.get_my_memorial_backup_v71(m) is null or public.get_my_gallery_storage(m) is null then raise exception 'backup access lost';end if;
 begin perform public.reserve_gallery_upload(m,1024);raise exception 'accepted paused upload' using errcode='XX000';
 exception when raise_exception then if sqlerrm not like 'New uploads are paused%' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.member'),true);
 if public.btd90_preservation('mine')->'accounts'<>'[]'::jsonb or public.btd90_preservation('scan',packet)->>'notice'<>'false'
 or public.btd90_portrait_allowed(m) then raise exception 'cross owner read';end if;
 begin perform public.btd90_preservation('preferences',jsonb_build_object('cycle_id',cid,'email',false,'push',false));raise exception 'cross edit';exception when insufficient_privilege then null;end;
 begin perform public.btd90_preservation('snapshot');raise exception 'nonstaff';exception when insufficient_privilege then null;end;
 begin perform btd_commerce_test.v90_tick();raise exception 'scheduler permission';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role anon;
do $$ declare p jsonb;begin
 begin perform public.btd90_preservation('mine');raise exception 'anonymous allowed';exception when insufficient_privilege then null;end;
 p:=public.get_public_memorial(current_setting('qa.device')::uuid);
 if p is not null or not exists(select from public.lookup_device(current_setting('qa.device')::uuid) where portal_status='suspended' and memorial_public_id is null) then raise exception 'suspension failed';end if;
end $$;
reset role;
-- Verify manual actions, duplicate submission, isolation and recovery.
set local role authenticated;
do $$ declare cid uuid:=current_setting('qa.cid')::uuid;m uuid:=current_setting('qa.mid')::uuid;
 t date:=(now() at time zone 'America/Chicago')::date; x jsonb; p jsonb; kind text; due date:=t-91;begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 x:=public.btd90_preservation('snapshot');
 if x::text like '%Fixture story%' or x::text like '%'||m||'%' or x::text like '%'||current_setting('qa.owner')||'%' then raise exception 'staff data minimization';end if;
 foreach kind in array array['extend','waive','cash','check'] loop
  p:=jsonb_build_object('cycle_id',cid,'id',gen_random_uuid(),'expected_cents',1000,'expected_due_on',due,'acknowledged',true);
  if kind='extend' then p:=p||jsonb_build_object('until',t+30);end if;
  begin perform public.btd90_preservation(kind,p||'{"expected_cents":1}'::jsonb);raise exception 'price tamper' using errcode='XX000';exception when raise_exception then null;end;
  begin perform public.btd90_preservation(kind,p||'{"acknowledged":false}'::jsonb);raise exception 'unconfirmed' using errcode='XX000';exception when raise_exception then null;end;
  x:=public.btd90_preservation(kind,p);
  if (x->>'actual_charge_cents')::int<>0 or x->>'duplicate'<>'false' or public.btd90_preservation(kind,p)->>'duplicate'<>'true' then raise exception 'retry';end if;
  begin perform public.btd90_preservation(kind,p||jsonb_build_object('id',gen_random_uuid()));raise exception 'stale or duplicate' using errcode='XX000';exception when raise_exception then null;end;
  if kind<>'extend' then due:=(due+interval '1 year')::date;end if;
  if (x->>'next_due')::date is distinct from due then raise exception 'anniversary';end if;
  perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
  if public.get_public_memorial(current_setting('qa.device')::uuid) is null then raise exception 'still blocked';end if;
  if not public.btd90_portrait_allowed(m) then raise exception 'upload not restored';end if;
  if kind='extend' then perform public.reserve_gallery_upload(m,1024);end if;
  perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 end loop;
 x:=public.btd82_security('backup');
 if x::text like '%'||cid||'%' or x::text like '%'||m||'%' then raise exception 'family in test backup';end if;
 if jsonb_typeof(x->'v90_cycles') is distinct from 'array' then raise exception 'training recovery';end if;
 begin perform public.btd90_preservation('charge',p);raise exception 'unexpected action' using errcode='XX000';exception when raise_exception then null;end;
end $$;
reset role;
do $$ declare cid uuid:=current_setting('qa.cid')::uuid;begin
 if (select count(*) from btd_commerce_test.v90_history where cycle_id=cid)<>4 or
 (select count(*) from btd_commerce_test.v90_previews where cycle_id=cid and milestone in ('receipt','waived'))<>9 then raise exception 'receipt history';end if;
 if btd_commerce_test.v90_queue(btd_commerce_test.v90_today(),cid)<>0 then raise exception 'reminder after payment';end if;
 if exists(select from pg_class c where c.relnamespace='btd_commerce_test'::regnamespace and left(c.relname,4)='v90_' and c.relkind in ('r','v') and (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))) then raise exception 'direct table access';end if;
 if exists(select from pg_proc p where p.pronamespace='btd_commerce_test'::regnamespace and left(p.proname,4)='v90_' and (has_function_privilege('anon',p.oid,'execute') or (p.proname not in ('v90_api','v90_portrait') and has_function_privilege('authenticated',p.oid,'execute')))) then raise exception 'unintended routine grant';end if;
 if exists(select from btd_commerce_test.v90_history where actual_charge_cents<>0) or exists(select from btd_commerce_test.v90_previews where state<>'preview_only') then raise exception 'external side effects';end if;
end $$;
select 'V90 preservation checks passed' as result;
rollback;
