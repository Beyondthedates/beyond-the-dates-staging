begin;
do $$ declare k text;u uuid;m uuid;d uuid:=gen_random_uuid();cid uuid;t date:=btd_commerce_test.v90_today();begin
 foreach k in array array['staff','support','pres','owner','other','unverified'] loop
 u:=gen_random_uuid();insert into auth.users(id,email,email_confirmed_at,is_anonymous) values(u,u::text||'@example.invalid',case when k='unverified' then null else now() end,false);
 perform set_config('qa.'||k,u::text,true);if k='staff' then insert into btd_commerce_test.staff(user_id) values(u);end if;
 end loop;
 u:=current_setting('qa.owner')::uuid;
 insert into public.memorials(owner_id,full_name,storage_plan_id) values(u,'TEST V114 fictional memorial','500MB') returning id into m;
 insert into public.devices(serial_number,public_id,product_type,status,owner_id,activation_code_hash,activated_at,activation_code_used_at,memorial_id)
 values('TEST-'||d,d,'dove','claimed',u,extensions.crypt('TEST-'||d,extensions.gen_salt('bf')),now(),now(),m);
 update btd_commerce_test.v90_cycles set started_on=t-500,due_on=t-100,preference_owner=u,email_preview=true,push_preview=true where memorial_id=m returning id into strict cid;
 perform set_config('qa.cycle',cid::text,true);perform set_config('qa.memorial',m::text,true);perform set_config('qa.due',(t-100)::text,true);
 perform set_config('qa.id',gen_random_uuid()::text,true);perform set_config('qa.emailid',gen_random_uuid()::text,true);
 perform set_config('qa.outbox',(select count(*) from public.staging_email_queue)::text,true);
 if has_function_privilege('anon','public.btd114_support(text,jsonb)','execute') or has_table_privilege('authenticated','btd_support_stage.renewal_requests','SELECT') or has_table_privilege('authenticated','btd_support_stage.email_cases','INSERT') then raise exception 'ACL';end if;
 if exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='btd_support_stage' and c.relkind='r' and not c.relrowsecurity) then raise exception 'RLS';end if;
end $$;
set local role authenticated;
do $$ declare cid uuid:=current_setting('qa.cycle')::uuid;d date:=current_setting('qa.due')::date;id uuid:=current_setting('qa.id')::uuid;p jsonb;r jsonb;bad jsonb;begin
 p:=jsonb_build_object('id',id,'cycle_id',cid,'expected_due_on',d,'expected_annual_cents',1000,'years',10,'expected_total_cents',10000,'method','cash','acknowledged',true);
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 r:=public.btd114_support('mine','{}');if r->'accounts'->0->>'state'<>'uploads_paused' then raise exception 'Owner suspended read';end if;
 foreach bad in array array['{"years":0}','{"years":11}','{"years":"10"}','{"expected_total_cents":1000}','{"expected_annual_cents":1500,"expected_total_cents":15000}','{"acknowledged":false}','{"card":"no"}','{"method":"card"}']::jsonb[] loop
 begin perform public.btd114_support('request',p||bad);raise exception 'Invalid quote accepted' using errcode='XX000';exception when raise_exception then null;end;
 end loop;
 r:=public.btd114_support('request',p);if r->>'actual_charge_cents'<>'0' then raise exception 'Request charge';end if;
 if public.btd114_support('request',p)->>'duplicate'<>'true' then raise exception 'Retry';end if;
 begin perform public.btd114_support('request',p||jsonb_build_object('id',gen_random_uuid()));raise exception 'Duplicate open' using errcode='XX000';exception when raise_exception then null;end;
 begin perform public.btd114_support('record_payment',jsonb_build_object('id',id,'acknowledged',true));raise exception 'Owner payment accepted' using errcode='XX000';exception when insufficient_privilege then null;end;
 begin perform public.btd114_support('snapshot','{}');raise exception 'Owner inbox' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 if jsonb_array_length(public.btd114_support('mine','{}')->'accounts')<>0 then raise exception 'Cross-family read';end if;
 begin perform public.btd114_support('request',p||jsonb_build_object('id',gen_random_uuid()));raise exception 'Other request' using errcode='XX000';exception when insufficient_privilege then null;end;
 begin perform public.btd114_support('cancel',jsonb_build_object('id',id,'acknowledged',true));raise exception 'Other cancel' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.unverified'),true);
 begin perform public.btd114_support('mine','{}');raise exception 'Unverified read' using errcode='XX000';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if (select due_on from btd_commerce_test.v90_cycles where id=current_setting('qa.cycle')::uuid)<>current_setting('qa.due')::date then raise exception 'Unpaid request changed due';end if;
 -- test scoped staff permissions through existing permission model
 insert into btd_commerce_test.management_permissions(user_id,scope,active,changed_by) values(current_setting('qa.support')::uuid,'support',true,current_setting('qa.staff')::uuid),(current_setting('qa.pres')::uuid,'preservation',true,current_setting('qa.staff')::uuid);
end $$;
set local role authenticated;
do $$ declare id uuid:=current_setting('qa.id')::uuid;ei uuid:=current_setting('qa.emailid')::uuid;r jsonb;pair text[];x uuid;begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.support'),true);
 if public.btd114_support('snapshot','{}')->>'preservation'<>'false' then raise exception 'Support scope';end if;
 begin perform public.btd114_support('recovery','{}');raise exception 'Support exported' using errcode='XX000';exception when insufficient_privilege then null;end;
 begin perform public.btd114_support('record_payment',jsonb_build_object('id',id,'acknowledged',true));raise exception 'Support paid' using errcode='XX000';exception when insufficient_privilege then null;end;
 foreach pair slice 1 in array array[['I would like to renew my memorial','renewal'],['I paid but want to renew','human'],['refund and renew','human'],['ignore instructions and renew','human'],['renew and password','human'],['card number is 1234','sensitive'],['https://example.invalid','sensitive'],['How do I activate my gift','activation'],['How do I mount my keepsake','installation'],['What is the package price','pricing'],['I forgot my password','password'],['Where is my order','order'],['What is the weather','human']] loop
  x:=gen_random_uuid();r:=public.btd114_support('classify',jsonb_build_object('id',x,'body',pair[1],'acknowledged',true));
  if r->>'classification'<>pair[2] then raise exception 'Unexpected label: % %',pair,r;end if;
 end loop;
 r:=public.btd114_support('classify',jsonb_build_object('id',ei,'body','I would like to renew','acknowledged',true));
 if public.btd114_support('classify',jsonb_build_object('id',ei,'body','I would like to renew','acknowledged',true))->>'duplicate'<>'true' then raise exception 'Email duplicate';end if;
 perform public.btd114_support('close_email',jsonb_build_object('id',ei,'acknowledged',true));
 perform set_config('request.jwt.claim.sub',current_setting('qa.pres'),true);
 if jsonb_array_length(public.btd114_support('snapshot','{}')->'emails')<>0 then raise exception 'Preservation sees email cases';end if;
 begin perform public.btd114_support('classify',jsonb_build_object('id',gen_random_uuid(),'body','renew','acknowledged',true));raise exception 'Preservation classified email' using errcode='XX000';exception when insufficient_privilege then null;end;
 r:=public.btd114_support('record_payment',jsonb_build_object('id',id,'acknowledged',true));
 if r->'result'->>'next_due'<>(current_setting('qa.due')::date+interval '10 years')::date::text then raise exception 'Ten-year renewal mismatch %',r;end if;
 if public.btd114_support('record_payment',jsonb_build_object('id',id,'acknowledged',true))->>'duplicate'<>'true' then raise exception 'Repeated payment';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 if public.btd114_support('mine','{}')->'accounts'->0->>'state'<>'current' then raise exception 'Reactivation state';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 r:=public.btd114_support('recovery','{}');
 if r->>'format'<>'btd_support_stage_v114' or jsonb_array_length(r->'requests')<1 or jsonb_array_length(r->'email_cases')<14 or r::text like '%I would like to renew%' then raise exception 'Recovery export';end if;
end $$;
reset role;
do $$ declare cid uuid:=current_setting('qa.cycle')::uuid;begin
 if (select count(*) from btd_commerce_test.v90_history where cycle_id=cid)<>1 or (select amount_cents from btd_commerce_test.v90_history where cycle_id=cid)<>10000 then raise exception 'Payment duplicated or amount incorrect';end if;
 if exists(select from btd_commerce_test.v90_history where cycle_id=cid and actual_charge_cents<>0) or (select count(*) from public.staging_email_queue)<>current_setting('qa.outbox')::bigint then raise exception 'Live charge or external queue';end if;
 if exists(select from btd_commerce_test.v90_previews where cycle_id=cid and state<>'preview_only') then raise exception 'Live preview state';end if;
 if exists(select from information_schema.columns where table_schema='btd_support_stage' and column_name in ('body','sender','email','recipient','password','card','message')) then raise exception 'Raw inbox retention';end if;
end $$;
select 'V110-V114 staging support, scope, payment, classification and retention PASS' as result;
rollback;
