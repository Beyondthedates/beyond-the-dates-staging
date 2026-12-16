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
do $$ declare m uuid:=current_setting('qa.mid')::uuid; t text; begin
 insert into public.memorial_public_settings(memorial_id,show_biography,show_photographs,show_videos,show_voice_recordings,show_family_tree,show_timeline,allow_candles,allow_visitor_memories)
 values(m,false,true,true,true,true,true,true,true);
 foreach t in array array['photo','video','audio'] loop
  insert into public.memorial_gallery(memorial_id,uploaded_by,object_path,media_type,mime_type,file_size_bytes,is_public)
  select m,current_setting('qa.owner')::uuid,m::text||'/'||gen_random_uuid(),t,case t when 'photo' then 'image/jpeg' when 'video' then 'video/mp4' else 'audio/mp4' end,123,vis from (values(true),(false)) as f(vis);
 end loop;
end $$;
set local role authenticated;
do $$ declare d uuid:=current_setting('qa.device')::uuid; m uuid:=current_setting('qa.mid')::uuid; u uuid:=current_setting('qa.member')::uuid; inv uuid; n uuid; s uuid; c uuid; begin
 if public.get_public_memorial(d) is not null or public.get_public_memorial_media(d)<>'[]'::jsonb then raise exception 'unpublished';end if;
 inv:=public.create_memorial_invitation(m,u||'@example.invalid','contributor');
 perform set_config('request.jwt.claim.sub',u::text,true);
 if exists(select 1 from public.memorials where id=m) or exists(select 1 from public.memorial_gallery where memorial_id=m) or exists(select 1 from storage.objects where bucket_id like 'memorial-%') then raise exception 'foreign read';end if;
 begin perform public.save_life_story(m,'Denied');raise exception 'foreign write' using errcode='XX000';exception when insufficient_privilege or raise_exception then null;end;
 if public.accept_memorial_invitation(inv) is distinct from m then raise exception 'accept';end if;
 if public.get_memorial_access_role(m) is distinct from 'contributor' then raise exception 'invitation';end if;
 c:=public.submit_memorial_contribution(m,'Fixture','Family note',null);
 begin perform public.get_my_memorial_backup_v71(m);raise exception 'member export' using errcode='XX000';exception when insufficient_privilege or raise_exception then null;end;
 begin perform public.set_memorial_publication(m,true);raise exception 'member publish' using errcode='XX000';exception when insufficient_privilege or raise_exception then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 perform public.review_memorial_contribution(c,'approved');
 n:=public.nominate_legacy_guardian_v71(m,u);
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform public.respond_legacy_guardian_v71(n,true);
 s:=public.request_memorial_succession_v712(m,n);
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 perform public.object_memorial_succession_v712(s);
 perform public.revoke_memorial_member(m,u);
 perform set_config('request.jwt.claim.sub',u::text,true);
 if public.get_memorial_access_role(m) is not null or exists(select 1 from public.memorial_gallery where memorial_id=m) then raise exception 'revocation';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 if public.get_my_memorial_backup_v71(m)::text not like '%Family note%' then raise exception 'backup';end if;
 perform public.set_memorial_publication(m,true);
end $$;
reset role;
do $$ declare d uuid:=current_setting('qa.device')::uuid; m uuid:=current_setting('qa.mid')::uuid; g record; begin
 for g in select * from public.memorial_gallery where memorial_id=m loop
  if exists(select 1 from public.authorize_public_memorial_media(d,g.id)) is distinct from g.is_public then raise exception 'sign visibility';end if;
  if exists(select 1 from public.authorize_public_memorial_media(gen_random_uuid(),g.id)) then raise exception 'wrong device';end if;
 end loop;
 if exists(select 1 from public.authorize_public_memorial_cover(d)) or exists(select 1 from public.authorize_public_memorial_media(d,null)) then raise exception 'missing cover or portrait';end if;
 perform public.submit_memorial_visitor_activity_v2(d,'candle','Guest','','');
 perform public.submit_memorial_visitor_activity_v2(d,'memory','Guest','Fixture pending','Friend');
 if public.get_public_memorial_activity(d)::text like '%Fixture pending%' then raise exception 'pending visible';end if;
 if (select count(*) from public.family_notifications where memorial_id=m and user_id=current_setting('qa.owner')::uuid)<2 then raise exception 'activity notifications';end if;
 perform set_config('qa.memory',(select id::text from public.memorial_visitor_memories where memorial_id=m),true);
end $$;
set local role authenticated;
select public.review_memorial_visitor_memory(current_setting('qa.memory')::uuid,'approved');
set local role anon;
do $$ declare d uuid:=current_setting('qa.device')::uuid; j jsonb:=public.get_public_memorial(d); begin
 if (select portal_status from public.lookup_device(d)) is distinct from 'memorial_available' or j->>'full_name' is distinct from 'Fixture' or j->>'biography' is not null or j::text like '%Test Garden%' or j::text not like '%Graduation%' then raise exception 'publication filtering';end if;
 if jsonb_array_length(public.get_public_memorial_media(d)) is distinct from 3 or public.get_public_memorial_family_tree(d)::text like '%Private relative%' then raise exception 'gallery or tree';end if;
 if public.get_public_memorial_activity(d)::text not like '%Fixture pending%' then raise exception 'approved absent';end if;
end $$;
set local role authenticated;
select public.set_memorial_publication(current_setting('qa.mid')::uuid,false);
reset role;
do $$ declare d uuid:=current_setting('qa.device')::uuid; begin
 if public.get_public_memorial(d) is not null or exists(select 1 from public.memorial_gallery g cross join lateral public.authorize_public_memorial_media(d,g.id) a where g.memorial_id=current_setting('qa.mid')::uuid) then raise exception 'unpublish';end if;
end $$;
select 'V85 activation, cross-account, contributor, guardian, storage, moderation, private fields, signing eligibility, publication and export' passed;
rollback;
