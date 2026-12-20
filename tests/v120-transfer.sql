begin;
-- Fictional, transaction-scoped test of the existing private editor contract.
do $$ declare u uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid(); m uuid; begin
 insert into auth.users(id,email,email_confirmed_at,is_anonymous)
 select id,id::text||'@example.invalid',now(),false from unnest(array[u,stranger]) id;
 insert into public.memorials(owner_id,full_name,storage_plan_id,biography)
 values(u,'Fictional V120','500MB','Original') returning id into m;
 perform set_config('qa.owner',u::text,true);
 perform set_config('qa.stranger',stranger::text,true);
 perform set_config('qa.memorial',m::text,true);
 if not exists(select from information_schema.columns where table_schema='public' and table_name='memorial_gallery'
   and column_name='is_public' and column_default='false') then raise exception 'gallery default not private'; end if;
end $$;
set local role authenticated;
do $$ declare m uuid:=current_setting('qa.memorial')::uuid; u uuid:=current_setting('qa.owner')::uuid;
 s jsonb; story text:=E'Original\n\nFrom a fictional transfer'; begin
 perform set_config('request.jwt.claim.sub',u::text,true);
 if not exists(select id,owner_id,full_name,birth_date,death_date,biography,legacy_kind,is_published
   from public.memorials where id=m and owner_id=u and legacy_kind='memorial' and is_published=false)
 then raise exception 'private owner read';end if;
 perform media_type,object_path,file_size_bytes from public.memorial_gallery where memorial_id=m;
 s:=public.get_my_gallery_storage(m)::jsonb;
 if coalesce((s->>'available_bytes')::bigint,0)<=0 or (s->>'available_bytes')::bigint>524288000 then raise exception 'quota';end if;
 if public.update_my_memorial(m,'Fictional V120','1940-01-02','2020-01-03',story) is not true then raise exception 'owner update failed';end if;
 begin perform public.update_my_memorial(m,'Bad dates','2001-01-02','1990-01-02','bad'); raise exception 'invalid dates accepted' using errcode='XX000';exception when raise_exception then null;end;
 begin perform public.update_my_memorial(m,'Too long',null,null,repeat('x',50001)); raise exception 'story too long accepted' using errcode='XX000';exception when raise_exception then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.stranger'),true);
 if exists(select from public.memorials where id=m) then raise exception 'private draft visible'; end if;
 if public.update_my_memorial(m,'Wrong owner',null,null,'change') is not false then raise exception 'cross-owner update';end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if not exists(select from public.memorials where id=m and biography=story and birth_date='1940-01-02' and death_date='2020-01-03'
   and full_name='Fictional V120' and is_published=false) then raise exception 'draft mismatch';end if;
end $$;
reset role;
select 'V120 private memorial, ownership, dates, biography, gallery defaults and quota' as passed;
rollback;
