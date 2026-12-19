begin;
select set_config('btdtest.fictional',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values(current_setting('btdtest.fictional')::uuid,current_setting('btdtest.fictional')||'@example.invalid',now(),false);
select set_config('btdtest.owner',(select user_id::text from btd_commerce_test.staff limit 1),true),set_config('btdtest.employee',(select current_setting('btdtest.fictional')),true);
select set_config('btdtest.orders',(select count(*)::text from btd_commerce_test.orders),true),set_config('btdtest.inventory',(select count(*)::text from btd_commerce_test.inventory),true);
select set_config('request.jwt.claim.sub',current_setting('btdtest.owner'),true);set local role authenticated;
do $$ declare s jsonb; target uuid:=current_setting('btdtest.employee')::uuid; denied bool:=false; p jsonb; begin
 s:=public.btd82_security('snapshot');if s->>'mode'<>'simulation_only' or s->'checks'->>'all_commerce_rls'<>'true' or s->'checks'->>'no_client_table_grants'<>'true' then raise exception 'security check failed';end if;
 if target is null then raise exception 'no verified nonowner test account';end if;
 begin perform public.btd82_security('permission',jsonb_build_object('user_id',auth.uid(),'scope','finance','active',false,'acknowledged',true));exception when others then denied:=true;end;if not denied then raise exception 'owner self alteration allowed';end if;
 perform public.btd82_security('permission',jsonb_build_object('user_id',target,'scope','support','active',true,'acknowledged',true));
 s:=public.btd82_security('snapshot');if not exists(select 1 from jsonb_array_elements(s->'audit') x where x->>'table_name'='management_permissions' and x->>'operation'='INSERT') then raise exception 'audit missing';end if;
 s:=public.btd82_security('backup');if s->>'format'<>'btd-commerce-recovery-v82' or jsonb_array_length(s->'orders')<>current_setting('btdtest.orders')::int or jsonb_array_length(s->'inventory')<>current_setting('btdtest.inventory')::int or s ? 'auth' or s ? 'memorials' then raise exception 'backup invalid';end if;
end $$;
select set_config('request.jwt.claim.sub',current_setting('btdtest.employee'),true);
do $$ begin
 perform public.btd80_support('snapshot');
 begin perform public.btd79_finance('snapshot');raise exception 'finance escalation';exception when insufficient_privilege then null;end;
 begin perform public.btd81_preservation('snapshot');raise exception 'preservation escalation';exception when insufficient_privilege then null;end;
 begin perform public.btd82_security('backup');raise exception 'backup escalation';exception when insufficient_privilege then null;end;
 begin perform public.btd74_console('snapshot');raise exception 'legacy console escalation';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('btdtest.owner'),true);
do $$ begin perform public.btd82_security('permission',jsonb_build_object('user_id',current_setting('btdtest.employee'),'scope','support','active',false,'acknowledged',true));perform public.btd79_finance('snapshot');perform public.btd81_preservation('snapshot');end $$;
select set_config('request.jwt.claim.sub',current_setting('btdtest.employee'),true);
do $$ begin begin perform public.btd80_support('snapshot');raise exception 'revocation not effective';exception when insufficient_privilege then null;end;end $$;
reset role;select 'V82 owner, scoped support employee, cross-scope and legacy denial, backup, audit, owner self-change guard, immediate revocation' passed,not has_function_privilege('anon','public.btd82_security(text,jsonb)','EXECUTE') anonymous_denied,not has_table_privilege('authenticated','btd_commerce_test.management_audit','SELECT') direct_denied;
rollback;

