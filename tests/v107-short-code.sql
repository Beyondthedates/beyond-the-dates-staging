begin;
-- Fictional accounts and data only. No messages, actual funds, physical devices or permanent records.
do $$ declare n text; u uuid;begin
 foreach n in array array['owner','staff','other','unverified','second_staff'] loop
   u:=gen_random_uuid();
   insert into auth.users(id,email,email_confirmed_at,is_anonymous) values(u,u::text||'@example.invalid',case when n='unverified' then null else now() end,false);
   perform set_config('qa.'||n,u::text,true);
   if n in ('staff','second_staff') then insert into btd_commerce_test.staff(user_id) values(u);end if;
 end loop;
 if has_function_privilege('anon','public.btd_christmas_v105(text,jsonb)','EXECUTE') or has_table_privilege('authenticated','btd_christmas_stage.gifts','SELECT') or has_table_privilege('authenticated','btd_christmas_stage.audit','SELECT') then raise exception 'RPC/table ACL failed';end if;
end $$;
set local role authenticated;
do $$ declare p jsonb;r jsonb;v jsonb;id uuid; mid uuid; route uuid;c text; bad jsonb; ref text:='TEST-'||gen_random_uuid();d jsonb;rev text; url text;begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.unverified'),true);
 begin perform public.btd_christmas_v105('catalog');raise exception 'Unverified allowed' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 p:=jsonb_build_object('reference',ref,'email',current_setting('qa.owner')||'@example.invalid','ack',true);
 begin perform public.btd_christmas_v105('issue',p);raise exception 'Nonstaff issue' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 r:=public.btd_christmas_v105('issue',p);id:=(r->>'id')::uuid;c:=r->>'code';
 if r->>'cash_cents'<>'7999' or r->>'actual_charge_cents'<>'0' or c !~ '^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$' then raise exception 'Issue amount/code';end if;
 if public.btd_christmas_v105('staff_list')::text like '%'||c||'%' then raise exception 'Code exposed in list';end if;
 perform set_config('qa.pilot_id',id::text,true);
 perform set_config('qa.pilot_code',c,true);
 perform set_config('request.jwt.claim.sub',current_setting('qa.second_staff'),true);
 if public.btd_christmas_v105('staff_list')<>'[]'::jsonb then raise exception 'Other staff list leaked';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 v:=public.btd_christmas_v105('catalog')->'agreements';
 p:=jsonb_build_object('code',lower(substr(c,1,4))||'-'||lower(substr(c,5,4))||' '||lower(substr(c,9,4)),'name','TEST Christmas father','ack',true,'agreements',v,'consent','{"terms":true,"privacy":true,"preservation":true,"liability":true,"backup":true}'::jsonb);
 if public.btd_christmas_v105('claim',p)->>'ok'<>'false' then raise exception 'Wrong account claimed';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 begin perform public.btd_christmas_v105('claim',p-'consent');raise exception 'Missing consent accepted' using errcode='XX000';exception when raise_exception then null;end;
 begin perform public.btd_christmas_v105('claim',p||'{"agreements":{}}');raise exception 'Old terms accepted' using errcode='XX000';exception when raise_exception then null;end;
 r:=public.btd_christmas_v105('claim',p); mid:=(r->>'memorial_id')::uuid;route:=(r->>'route_id')::uuid;
 if r->>'ok'<>'true' or public.get_memorial_access_role(mid)<>'owner' or public.get_public_memorial(route) is not null then raise exception 'Private claim';end if;
 if public.btd_christmas_v105('claim',p)->>'ok'<>'false' then raise exception 'Duplicate claim';end if;
 if (public.get_my_gallery_storage(mid)->>'limit_bytes')::bigint<>524288000 then raise exception 'Wrong storage';end if;
 perform set_config('qa.pilot_mid',mid::text,true);perform set_config('qa.pilot_route',route::text,true);
 perform public.btd_christmas_v105('answers',jsonb_build_object('id',id,'answers','{"q1":"TEST father","q27":"Fictional memory"}'::jsonb));
 perform public.btd_christmas_v105('request_upgrade',jsonb_build_object('id',id,'design','TEST dove'));
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 begin perform public.btd_christmas_v105('staff_read',jsonb_build_object('id',id));raise exception 'No grant read' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform public.btd_christmas_v105('record_upgrade',jsonb_build_object('id',id,'ack',true));
 url:='https://beyondthedates.github.io/beyond-the-dates-staging/?device='||route;
 begin perform public.btd_christmas_v105('verify_route',jsonb_build_object('id',id,'serial','TEST-'||upper(gen_random_uuid()::text),'qr',url,'nfc','wrong','qa',true));raise exception 'Bad route allowed' using errcode='XX000';exception when raise_exception then null;end;
 perform public.btd_christmas_v105('verify_route',jsonb_build_object('id',id,'serial','TEST-'||upper(gen_random_uuid()::text),'qr',url,'nfc',url,'qa',true));
 if not exists(select 1 from jsonb_array_elements(public.btd_christmas_v105('staff_list')) x where x->>'id'=id::text and x->>'upgrade_cents'='4001' and x->>'upgrade_state'='route_verified_test') then raise exception 'Upgrade amount/status';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 perform public.btd_christmas_v105('grant_help',jsonb_build_object('id',id,'ack',true));
 perform set_config('request.jwt.claim.sub',current_setting('qa.second_staff'),true);
 begin perform public.btd_christmas_v105('staff_read',jsonb_build_object('id',id));raise exception 'Different helper read' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 if public.btd_christmas_v105('mine')<>'[]'::jsonb then raise exception 'Foreign gift leak';end if;
 begin perform public.btd_christmas_v105('answers',jsonb_build_object('id',id,'answers','{}'::jsonb));raise exception 'Foreign edit' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 d:=public.btd_christmas_v105('staff_read',jsonb_build_object('id',id));
 if d->'answers'->>'q1'<>'TEST father' then raise exception 'Staff questionnaire';end if;
 perform public.btd_christmas_v105('staff_draft',jsonb_build_object('id',id,'draft','Fictional approved life story.'));
 begin perform public.btd_christmas_v105('accept_draft',jsonb_build_object('id',id,'ack',true));raise exception 'Staff accepted draft' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 perform public.btd_christmas_v105('revoke_help',jsonb_build_object('id',id));
 select x->>'draft_revision' into rev from jsonb_array_elements(public.btd_christmas_v105('mine')) x where x->>'id'=id::text;
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 begin perform public.btd_christmas_v105('staff_draft',jsonb_build_object('id',id,'draft','Rejected revision'));raise exception 'Revoked helper edit' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 if public.get_public_memorial(route) is not null then raise exception 'Published without owner';end if;
 perform public.btd_christmas_v105('accept_draft',jsonb_build_object('id',id,'revision',rev,'ack',true));
 if public.get_public_memorial(route) is not null then raise exception 'Draft published automatically';end if;
 perform public.set_memorial_publication(mid,true);
 if public.get_public_memorial(route)->>'full_name' is distinct from 'TEST Christmas father' then raise exception 'Public route wrong';end if;
 perform public.set_memorial_publication(mid,false);
 -- Second gift can be voided and never redeemed.
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 r:=public.btd_christmas_v105('issue',jsonb_build_object('reference','TEST-'||gen_random_uuid(),'email',current_setting('qa.owner')||'@example.invalid','ack',true));
 perform public.btd_christmas_v105('void',jsonb_build_object('id',r->>'id'));
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 if public.btd_christmas_v105('claim',p||jsonb_build_object('code',r->>'code'))->>'ok'<>'false' then raise exception 'Voided gift claimed';end if;
 -- Failed attempts persist and eventually return bounded rate limit; no exception path exposes code.
 for i in 1..12 loop
  bad:=public.btd_christmas_v105('claim',p||'{"code":"bad"}');
 end loop;
 if bad->>'message'<>'Too many attempts. Try again later.' then raise exception 'Rate limit failed';end if;
end $$;
reset role;
do $$ declare gid uuid:=current_setting('qa.pilot_id')::uuid;mid uuid:=current_setting('qa.pilot_mid')::uuid;begin
 if (select count(*) from public.devices where memorial_id=mid)<>1 or (select count(*) from btd_commerce_test.v90_cycles where memorial_id=mid)<>1 then raise exception 'Duplicate entitlement or renewal';end if;
 if (select due_on-started_on from btd_commerce_test.v90_cycles where memorial_id=mid) not between 365 and 366 then raise exception 'Preservation interval';end if;
 if (select biography from public.memorials where public.memorials.id=mid)<>'Fictional approved life story.' then raise exception 'Owner acceptance failed';end if;
 if (select is_published from public.memorials where public.memorials.id=mid) then raise exception 'Should be private';end if;
 if not exists(select from btd_christmas_stage.audit a where a.gift_id=gid and a.event='staff_read') or not exists(select from btd_christmas_stage.audit a where a.gift_id=gid and a.event='revoke_help') then raise exception 'Missing audit';end if;
 if exists(select from btd_christmas_stage.gifts g where g.id=gid and encode(g.token_hash,'hex')=lower(current_setting('qa.pilot_code'))) then raise exception 'Plaintext persisted';end if;
end $$;
-- Transaction-local SQL recovery drill for the new tables, not a managed database / object-storage restore.
create temporary table qa_gift_restore as select * from btd_christmas_stage.gifts where id=current_setting('qa.pilot_id')::uuid;
create temporary table qa_audit_restore as select * from btd_christmas_stage.audit where gift_id=current_setting('qa.pilot_id')::uuid;
create temporary table qa_attempt_restore as select * from btd_christmas_stage.attempts where actor=current_setting('qa.owner')::uuid;
do $$ begin
 if (select count(*) from qa_gift_restore)<>1 or not exists(select from qa_audit_restore where event='claimed_private') or (select count(*) from qa_attempt_restore)<10 then raise exception 'Pilot recovery snapshot incomplete';end if;
 if exists((select * from qa_gift_restore) except (select * from btd_christmas_stage.gifts where id=current_setting('qa.pilot_id')::uuid)) then raise exception 'Pilot recovery data mismatch';end if;
end $$;
select 'PASS: private gift reservation, verified recipient, all consent gates, duplicate/void denial, rate limiting, 500 MB, one preservation cycle, upgrade credit, route QA, optional questionnaire, revocable scoped assistance, owner-approved private story and audit' result;
-- A reserved legacy code remains usable; no existing gifts are changed.
do $$ declare legacy text:=upper(encode(extensions.gen_random_bytes(16),'hex')); other uuid:=current_setting('qa.other')::uuid;begin
 insert into btd_christmas_stage.gifts(reference,issuer,recipient_hash,token_hash) values('TEST-LEGACY-'||upper(gen_random_uuid()::text),current_setting('qa.staff')::uuid,extensions.digest(other::text||'@example.invalid','sha256'),extensions.digest(legacy,'sha256'));
 perform set_config('qa.legacy',legacy,true);
end $$;
set local role authenticated;
do $$ declare r jsonb; p jsonb;begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 p:=jsonb_build_object('code',lower(current_setting('qa.legacy')),'name','TEST legacy code compatibility','ack',true,'agreements',public.btd_christmas_v105('catalog')->'agreements','consent','{"terms":true,"privacy":true,"preservation":true,"liability":true,"backup":true}'::jsonb);
 r:=public.btd_christmas_v105('claim',p);if r->>'ok'<>'true' then raise exception 'Legacy compatibility failed';end if;
end $$;
reset role;
select 'PASS: new 12-character format, mixed case and separators, existing legacy code compatibility' as format_qa;
rollback;