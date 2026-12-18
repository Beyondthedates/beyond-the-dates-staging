begin;
do $$ declare u uuid:=gen_random_uuid();v uuid:=gen_random_uuid();m uuid;n uuid;begin
 insert into auth.users(id,email,email_confirmed_at,is_anonymous) values(u,u||'@example.invalid',null,false),(v,v||'@example.invalid',now(),false);
 insert into public.memorials(owner_id,full_name,is_published,storage_plan_id,legacy_kind) values(u,'TEST unverified legacy owner',false,'500MB','memorial') returning id into m;
 insert into public.memorials(owner_id,full_name,is_published,storage_plan_id,legacy_kind) values(v,'TEST verified legacy owner',false,'500MB','memorial') returning id into n;
 perform set_config('qa.u',u::text,true);perform set_config('qa.v',v::text,true);perform set_config('qa.m',m::text,true);perform set_config('qa.n',n::text,true);
end $$;
set local role authenticated;
do $$ declare m uuid:=current_setting('qa.m')::uuid;n uuid:=current_setting('qa.n')::uuid;begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.u'),true);
 if exists(select from public.memorials where id=m) then raise exception 'Unverified owner RLS read';end if;
 if public.can_manage_family_tree(m) or public.can_read_memorial_photo(m::text) then raise exception 'Unverified tree/photo permission';end if;
 if exists(select from public.get_my_burial_location(m)) then raise exception 'Unverified burial read';end if;
 if exists(select from public.list_memorial_connections(m)) then raise exception 'Unverified connections read';end if;
 begin perform public.get_my_gallery_storage(m);raise exception 'Unverified gallery storage allowed' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.v'),true);
 if not public.can_manage_family_tree(n) or not public.can_read_memorial_photo(n::text) or not exists(select from public.memorials where id=n) then raise exception 'Verified owner denied';end if;
 if public.can_manage_family_tree(m) or public.can_read_memorial_photo(m::text) then raise exception 'Cross-owner allowed';end if;
 if (public.get_my_gallery_storage(n)->>'limit_bytes')::bigint<>524288000 then raise exception 'Storage entitlement failed';end if;
end $$;
reset role;
select 'PASS V106 verified owner, denied unverified and cross-owner, 500 MB' as result;
rollback;