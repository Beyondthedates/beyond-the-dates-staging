begin;
select set_config('request.jwt.claim.sub',(select user_id::text from btd_commerce_test.staff limit 1),true);
set local role authenticated;
do $$ declare s jsonb; oid uuid; r uuid:=gen_random_uuid(); p jsonb; x jsonb; rejected bool:=false; begin
 s:=public.btd79_finance('snapshot'); if s->>'mode'<>'simulation_only' or (s->>'actual_charge_cents')::int<>0 then raise exception 'incorrect mode';end if;
 oid:=(s->'orders'->0->>'id')::uuid; if oid is null then raise exception 'no approved test order';end if;
 p:=jsonb_build_object('id',r,'order_id',oid,'category','merchant_fee','amount_cents',350,'entry_date',current_date,'description','TEST fee','acknowledged',true);
 x:=public.btd79_finance('record',p);if x->>'duplicate'<>'false' then raise exception 'not inserted';end if;
 x:=public.btd79_finance('record',p);if x->>'duplicate'<>'true' then raise exception 'duplicate failure';end if;
 begin perform public.btd79_finance('record',p||'{"amount_cents":351}');exception when others then rejected:=true;end;if not rejected then raise exception 'changed duplicate accepted';end if;
 rejected:=false;begin perform public.btd79_finance('record',p||jsonb_build_object('id',gen_random_uuid(),'category','refund','amount_cents',100000000));exception when others then rejected:=true;end;if not rejected then raise exception 'excessive refund accepted';end if;
 if not exists(select 1 from jsonb_array_elements(public.btd79_finance('snapshot')->'entries') e where e->>'id'=r::text) then raise exception 'entry absent';end if;
 if public.btd74_console('snapshot')->>'mode'<>'simulation_only' then raise exception 'legacy regression';end if;
end $$;
reset role; select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);set local role authenticated;
do $$ begin begin perform public.btd79_finance('snapshot');raise exception 'nonstaff allowed';exception when insufficient_privilege then null;end;end $$;
reset role;
select 'V79 finance write, readback, duplicate, mismatch, refund cap, legacy snapshot, nonstaff denial' as passed, not has_function_privilege('anon','public.btd79_finance(text,jsonb)','EXECUTE') as anonymous_denied, not has_table_privilege('authenticated','btd_commerce_test.finance_entries','SELECT') as direct_denied;
rollback;
