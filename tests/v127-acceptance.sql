begin;
-- Staging-only, transaction-local fictitious identities. No external mail/push/Storage calls.
-- Validate all default-deny tables, even where a column-level grant could bypass a table ACL.
do $$ begin
 if exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','p') and (n.nspname='public' or n.nspname like 'btd_%')
 and c.relrowsecurity and not exists(select from pg_policy p where p.polrelid=c.oid)
 and (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')
 or has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES') or has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 then raise exception 'Default-deny table still has a customer grant';end if;
 if exists(select from pg_policies where schemaname in ('public','storage') and concat(qual,with_check) ~* 'raw_user_meta_data|user_metadata|auth[.]role[(]')
 then raise exception 'Unsafe policy authorization claim';end if;
 if exists(select from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='public' or n.nspname like 'btd_%') and p.prosecdef and has_function_privilege('authenticated',p.oid,'EXECUTE') and not coalesce(p.proconfig @> array['search_path=""'],false))
 then raise exception 'Authenticated privileged endpoint has unsafe search path';end if;
end $$;
do $$ declare k text;u uuid;d uuid:=gen_random_uuid();m uuid;g uuid;f uuid; begin
 foreach k in array array['owner','outsider','unverified'] loop
  u:=gen_random_uuid();
  insert into auth.users(id,email,email_confirmed_at,is_anonymous,raw_user_meta_data)
   values(u,u||'@example.invalid',case when k='unverified' then null else now() end,false,'{"role":"owner","is_admin":true,"staff":true}');
  perform set_config('qa.'||k,u::text,true);
 end loop;
 u:=current_setting('qa.owner')::uuid;
 insert into public.memorials(owner_id,full_name,biography,is_published) values(u,'V127 Fictional','V127 private story',false) returning id into m;
 insert into public.devices(serial_number,product_type,public_id,status,owner_id,memorial_id,activated_at,activation_code_used_at)
 values('TEST-'||d,'dove',d,'claimed',u,m,now(),now());
 insert into public.memorial_public_settings(memorial_id,show_biography,show_family_tree,show_photographs) values(m,false,true,true);
 insert into public.memorial_timeline(memorial_id,title,event_year,date_precision) values(m,'V127 private event',1980,'year');
 insert into public.memorial_family_members(memorial_id,full_name,is_public) values(m,'V127 private relative',false) returning id into f;
 insert into public.memorial_gallery(memorial_id,uploaded_by,object_path,media_type,mime_type,file_size_bytes,is_public)
 values(m,u,m||'/gallery/'||gen_random_uuid()||'.jpg','photo','image/jpeg',123,false) returning id into g;
 perform set_config('qa.m',m::text,true);perform set_config('qa.d',d::text,true);perform set_config('qa.g',g::text,true);perform set_config('qa.f',f::text,true);
end $$;
set local role authenticated;
do $$ declare m uuid:=current_setting('qa.m')::uuid;d uuid:=current_setting('qa.d')::uuid;
 g uuid:=current_setting('qa.g')::uuid; f uuid:=current_setting('qa.f')::uuid; owner_id uuid:=current_setting('qa.owner')::uuid;
 actor text;stmt text;result jsonb;inv uuid;
begin
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 if public.get_memorial_access_role(m) is distinct from 'owner' or public.get_life_story(m) is distinct from 'V127 private story'
 then raise exception 'Owner positive control failed';end if;
 result:=public.get_my_memorial_backup_v71(m);
 if result->'memorial'->>'biography' is distinct from 'V127 private story' or result->'memorial' ? 'owner_id'
 or jsonb_array_length(result->'timeline')<>1 or result->'timeline'->0->>'title' is distinct from 'V127 private event'
 or jsonb_array_length(result->'gallery')<>1 or result->'gallery'->0->>'id' is distinct from g::text or result->'gallery'->0 ? 'uploaded_by'
 or result->'gallery'->0->'is_public' is distinct from 'false'::jsonb
 or jsonb_array_length(result->'family_members')<>1 or result->'family_members'->0->>'id' is distinct from f::text
 or result->'memorial'->'is_published' is distinct from 'false'::jsonb
 then raise exception 'Private owner backup manifest failed';end if;
 perform set_config('qa.backup',result::text,true);
 inv:=public.create_memorial_invitation(m,current_setting('qa.unverified')||'@example.invalid','viewer');
 -- Non-owner and unverified identities, with forged user-editable metadata.
 foreach actor in array array['outsider','unverified'] loop
  perform set_config('request.jwt.claim.sub',current_setting('qa.'||actor),true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('qa.'||actor),'role','authenticated','user_metadata',jsonb_build_object('role','owner','is_admin',true,'staff',true))::text,true);
  if public.get_memorial_access_role(m) is not null or public.can_manage_family_tree(m) or public.can_manage_life_story(m)
  or public.can_contribute_to_memorial(m) or public.can_read_shared_memorial(m) or public.can_read_memorial_photo(m::text) or public.can_read_shared_memorial_media(m::text)
  or exists(select from public.memorials where id=m) or exists(select from public.memorial_gallery where memorial_id=m)
  or exists(select from public.memorial_family_members where memorial_id=m)
  or btd_commerce_test.v90_portrait(m) or btd_expansion_stage.file_allowed(m::text||'/fake/original','read')
  or exists(select from public.get_my_burial_location(m)) or exists(select from public.list_memorial_connections(m))
  then raise exception 'Unauthorized direct or helper read: %',actor;end if;
  foreach stmt in array array[
   format('select public.get_life_story(%L)',m),format('select public.get_my_gallery_storage(%L)',m),
   format('select public.get_my_memorial_backup_v71(%L)',m),format('select public.get_my_public_memorial_settings(%L)',m),
   format('select public.get_my_memorial_cover(%L)',m),format('select public.get_my_portrait_position(%L)',m),
   format('select public.get_my_legacy_guardian_v71(%L)',m),format('select public.list_memorial_access(%L)',m),
   format('select public.list_memorial_access_activity(%L)',m),format('select public.list_memorial_contributions(%L)',m),
   format('select public.list_memorial_visitor_activity(%L)',m),format('select public.list_my_succession_requests_v712(%L)',m),
   format('select public.save_life_story(%L,%L)',m,'DENIED'),format('select public.set_memorial_publication(%L,true)',m),
   format('select public.set_family_member_visibility(%L,true)',f),format('select public.set_memorial_media_visibility(%L,true)',g),
   format('select public.set_memorial_family_tree_visibility(%L,true)',m),format('select public.set_my_memorial_cover(%L,%L,true)',m,g),
   format('select public.save_portrait_position(%L,50,50,1)',m),
   format('select public.save_burial_location(%L,%L,%L,%L,34,-88,true)',m,'Denied','Denied','Denied'),
   format('select public.save_memorial_reminder_preferences(%L,true,true,%L)',m,'America/Chicago'),
   format('select public.create_memorial_invitation(%L,%L,%L)',m,'denied@example.invalid','viewer'),
   format('select public.revoke_memorial_invitation(%L)',inv),
   format('select public.accept_memorial_invitation(%L)',inv),
   format('select public.reserve_gallery_upload(%L,123)',m),format('select public.reserve_video_upload(%L,123,%L)',m,'video/mp4'),
   format('select public.reserve_audio_upload(%L,123,%L)',m,'audio/mp4'),
   'select public.btd74_console(''snapshot'')','select public.btd79_finance(''snapshot'')','select public.btd80_support(''snapshot'')',
   'select public.btd81_preservation(''snapshot'')','select public.btd82_security(''snapshot'')','select public.btd83_readiness(''snapshot'')',
   'select btd_commerce_test.console(''snapshot'',''{}'')','select btd_commerce_test.finance_console(''snapshot'',''{}'')',
   'select btd_commerce_test.support_console(''snapshot'',''{}'')','select btd_commerce_test.preservation_console(''snapshot'',''{}'')',
   'select btd_commerce_test.security_console(''snapshot'',''{}'')','select btd_commerce_test.readiness_console(''snapshot'',''{}'')',
   'select btd_commerce_test.v90_api(''snapshot'',''{}'')','select btd_christmas_stage.action(''staff_list'',''{}'')',
   'select btd_expansion_stage.action(''staff_snapshot'',''{}'')','select btd_support_stage.api(''snapshot'',''{}'')',
   'select btd_support_stage.api(''recovery'',''{}'')'
  ] loop
   begin execute stmt;raise exception 'Unauthorized endpoint allowed: % / %',actor,stmt using errcode='XX000';
   exception when insufficient_privilege or raise_exception then null;end;
  end loop;
  -- These two endpoints legitimately return false on a foreign row instead of throwing.
  begin
   if public.update_my_memorial(m,'Denied',null,null,'Denied') is distinct from false then raise exception 'Foreign memorial update' using errcode='XX000';end if;
   if actor='unverified' then raise exception 'Unverified account not denied' using errcode='XX000';end if;
  exception when insufficient_privilege or raise_exception then if actor<>'unverified' then raise;end if;end;
  begin
   if public.update_my_gallery_memory(g,'Denied','Denied',null) is distinct from false then raise exception 'Foreign gallery update' using errcode='XX000';end if;
   if actor='unverified' then raise exception 'Unverified account not denied' using errcode='XX000';end if;
  exception when insufficient_privilege or raise_exception then if actor<>'unverified' then raise;end if;end;
 end loop;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
 if public.get_life_story(m) is distinct from 'V127 private story' or
 (select is_published from public.memorials where id=m) is distinct from false or
 (select is_public from public.memorial_gallery where id=g) is distinct from false
 then raise exception 'Failed authorization modified fixture';end if;
end $$;
reset role;
-- Isolated session-local restore of exported fixture metadata; deliberately not a database or byte restore.
do $$ declare doc jsonb:=current_setting('qa.backup')::jsonb; m uuid:=current_setting('qa.m')::uuid;begin
 create temporary table qa_v127_memorial on commit drop as select * from jsonb_populate_record(null::public.memorials,doc->'memorial');
 create temporary table qa_v127_timeline on commit drop as select * from jsonb_populate_recordset(null::public.memorial_timeline,doc->'timeline');
 create temporary table qa_v127_family on commit drop as select * from jsonb_populate_recordset(null::public.memorial_family_members,doc->'family_members');
 create temporary table qa_v127_gallery on commit drop as select * from jsonb_populate_recordset(null::public.memorial_gallery,doc->'gallery');
 if exists(select from qa_v127_memorial r join public.memorials o on o.id=r.id where to_jsonb(r)-'owner_id' is distinct from to_jsonb(o)-'owner_id')
 or (select count(*) from qa_v127_memorial where id=m and not is_published)<>1
 or exists((select * from qa_v127_timeline except all select * from public.memorial_timeline where memorial_id=m) union all (select * from public.memorial_timeline where memorial_id=m except all select * from qa_v127_timeline))
 or exists((select * from qa_v127_family except all select * from public.memorial_family_members where memorial_id=m) union all (select * from public.memorial_family_members where memorial_id=m except all select * from qa_v127_family))
 or exists((select to_jsonb(r)-'uploaded_by' from qa_v127_gallery r except all select to_jsonb(o)-'uploaded_by' from public.memorial_gallery o where memorial_id=m) union all (select to_jsonb(o)-'uploaded_by' from public.memorial_gallery o where memorial_id=m except all select to_jsonb(r)-'uploaded_by' from qa_v127_gallery r))
 then raise exception 'Metadata restore mismatch';end if;
end $$;
set local role anon;
do $$ declare d uuid:=current_setting('qa.d')::uuid;begin
 if public.get_public_memorial(d) is not null or public.get_public_memorial_activity(d) is not null or public.get_public_memorial_family_tree(d) is not null
 or public.get_public_portrait_position(d) is not null or public.get_public_memorial_media(d) is distinct from '[]'::jsonb
 or not exists(select from public.lookup_device(d) where portal_status='private' and memorial_public_id is null)
 then raise exception 'Anonymous unpublished content exposed';end if;
end $$;
reset role;
select 'PASS V127 default-deny ACLs, claim spoofing, owner positive control, 92 unauthorized endpoint trials, private export metadata restore and anonymous privacy' as result;
rollback;
