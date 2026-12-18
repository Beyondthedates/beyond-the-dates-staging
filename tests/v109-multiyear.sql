begin;
-- Only generated fictional records. The complete rehearsal is rolled back.
do $$ declare k text;u uuid;m uuid;d uuid:=gen_random_uuid();cid uuid;t date:=btd_commerce_test.v90_today();begin
 foreach k in array array['staff','owner','other','unverified'] loop
  u:=gen_random_uuid();insert into auth.users(id,email,email_confirmed_at,is_anonymous) values(u,u::text||'@example.invalid',case when k='unverified' then null else now() end,false);
  perform set_config('qa.'||k,u::text,true);
  if k='staff' then insert into btd_commerce_test.staff(user_id) values(u);end if;
 end loop;
 u:=current_setting('qa.owner')::uuid;
 insert into public.memorials(owner_id,full_name,storage_plan_id) values(u,'TEST V109 fictional memorial','500MB') returning id into m;
 insert into public.devices(serial_number,public_id,product_type,status,owner_id,activation_code_hash,activated_at,activation_code_used_at,memorial_id)
 values('TEST-'||d,d,'dove','claimed',u,extensions.crypt('TEST-'||d,extensions.gen_salt('bf')),now(),now(),m);
 update btd_commerce_test.v90_cycles set started_on=t-358,due_on=t+7,preference_owner=u,email_preview=true,push_preview=true where memorial_id=m returning id into strict cid;
 perform set_config('qa.cycle',cid::text,true);perform set_config('qa.memorial',m::text,true);perform set_config('qa.device',d::text,true);
 perform set_config('qa.due',(t+7)::text,true);perform set_config('qa.newdue',((t+7+interval '10 years')::date)::text,true);
 perform set_config('qa.outbox',(select count(*) from public.staging_email_queue)::text,true);
 if btd_commerce_test.v90_queue(t,cid)<>3 or btd_commerce_test.v90_queue(t,cid)<>0 then raise exception 'Old reminder/dedupe fixture';end if;
 if has_function_privilege('anon','public.btd90_preservation(text,jsonb)','execute') or has_table_privilege('authenticated','btd_commerce_test.v90_history','SELECT') then raise exception 'ACL';end if;
end $$;
set local role authenticated;
do $$ declare cid uuid:=current_setting('qa.cycle')::uuid;d date:=current_setting('qa.due')::date;nd date:=current_setting('qa.newdue')::date;p jsonb;r jsonb;j jsonb;bad jsonb;begin
 p:=jsonb_build_object('id',gen_random_uuid(),'cycle_id',cid,'expected_due_on',d,'expected_cents',1000,'years',10,'expected_total_cents',10000,'acknowledged',true);
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 if public.btd90_preservation('scan',jsonb_build_object('device',current_setting('qa.device')))->>'notice'<>'true' then raise exception 'Old notice absent';end if;
 begin perform public.btd90_preservation('cash',p);raise exception 'Owner recorded payment' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.unverified'),true);
 begin perform public.btd90_preservation('cash',p);raise exception 'Unverified recorded payment' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 foreach bad in array array['{"years":0}','{"years":11}','{"years":1.5}','{"years":"10"}','{"years":null}','{"expected_total_cents":1000}','{"expected_total_cents":null}','{"expected_total_cents":"10000"}','{"expected_cents":1500,"expected_total_cents":15000}','{"acknowledged":false}']::jsonb[] loop
  begin perform public.btd90_preservation('cash',p||bad);raise exception 'Invalid payment accepted: %',bad using errcode='XX000';exception when raise_exception then null;end;
 end loop;
 begin perform public.btd90_preservation('cash',p-'expected_total_cents');raise exception 'Missing total accepted' using errcode='XX000';exception when raise_exception then null;end;
 begin perform public.btd90_preservation('waive',p);raise exception 'Multiyear waiver accepted' using errcode='XX000';exception when raise_exception then null;end;
 r:=public.btd90_preservation('cash',p);
 if r->>'next_due'<>nd::text or r->>'payment_years'<>'10' or r->>'amount_cents'<>'10000' or r->>'actual_charge_cents'<>'0' then raise exception 'Ten year cash result %',r;end if;
 r:=public.btd90_preservation('cash',p);
 if r->>'duplicate'<>'true' or r->>'next_due'<>nd::text then raise exception 'Retry result';end if;
 begin perform public.btd90_preservation('cash',p||'{"years":2,"expected_total_cents":2000}');raise exception 'Mismatched retry accepted' using errcode='XX000';exception when raise_exception then null;end;
 begin perform public.btd90_preservation('cash',p||jsonb_build_object('id',gen_random_uuid()));raise exception 'Stale due accepted' using errcode='XX000';exception when raise_exception then null;end;
 r:=public.btd90_preservation('snapshot','{}');
 if exists(select from jsonb_array_elements(r->'previews') n where n->>'cycle_id'=cid::text and n->>'due_on'=d::text and n->>'milestone' not in ('receipt','waived')) then raise exception 'Obsolete reminder visible';end if;
 if not exists(select from jsonb_array_elements(r->'previews') n where n->>'cycle_id'=cid::text and n->>'milestone'='receipt' and n->>'body' like '%$100.00%10 years%'||nd::text||'%') then raise exception 'Receipt missing amount/term/date';end if;
 perform set_config('request.jwt.claim.sub',current_setting('qa.owner'),true);
 select v into strict j from jsonb_array_elements(public.btd90_preservation('mine','{}')->'accounts') v where v->>'id'=cid::text;
 if j->>'due_on'<>nd::text or j->>'state'<>'current' or j->'history'->0->>'payment_years'<>'10' or j->'history'->0->>'amount_cents'<>'10000' then raise exception 'Owner schedule/history mismatch';end if;
 if public.btd90_preservation('scan',jsonb_build_object('device',current_setting('qa.device')))->>'notice'<>'false' then raise exception 'Early scan notice';end if;
 begin perform public.btd90_preservation('request_support',jsonb_build_object('cycle_id',cid,'expected_due_on',nd,'route','email','autopay_info',false));raise exception 'Early request accepted' using errcode='XX000';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',current_setting('qa.other'),true);
 if public.btd90_preservation('mine','{}')->'accounts'<>'[]'::jsonb then raise exception 'Other owner saw history';end if;
end $$;
reset role;
do $$ declare cid uuid:=current_setting('qa.cycle')::uuid;nd date:=current_setting('qa.newdue')::date;d date:=current_setting('qa.due')::date;y int;begin
 if (select count(*) from btd_commerce_test.v90_history where cycle_id=cid)<>1 or (select count(*) from btd_commerce_test.v90_previews where cycle_id=cid and milestone='receipt')<>3 then raise exception 'Duplicate rows/receipt';end if;
 if (select count(*) from btd_commerce_test.v90_previews where cycle_id=cid and due_on=d and milestone='week')<>3 then raise exception 'Historical audit lost';end if;
 if btd_commerce_test.v90_queue(d,cid)<>0 or btd_commerce_test.v90_queue(nd-365,cid)<>0 or btd_commerce_test.v90_queue(nd-31,cid)<>0 then raise exception 'Premature reminder';end if;
 foreach y in array array[30,7,0,-14,-30,-90,-91] loop
  if btd_commerce_test.v90_queue(nd-y,cid)<>3 or btd_commerce_test.v90_queue(nd-y,cid)<>0 then raise exception 'New reminder milestone/duplicate %',y;end if;
 end loop;
 if btd_commerce_test.v90_status(nd,null,nd-31)<>'current' or btd_commerce_test.v90_status(nd,null,nd+91)<>'uploads_paused' then raise exception 'Status dates';end if;
 -- A later storage upgrade changes the future quoted rate, not the coverage date.
 update public.memorials set storage_plan_id='1GB' where id=current_setting('qa.memorial')::uuid;
 if (select due_on from btd_commerce_test.v90_book where id=cid)<>nd or (select annual_cents from btd_commerce_test.v90_book where id=cid)<>1500 then raise exception 'Upgrade changed paid-through date or failed rate';end if;
end $$;
set local role authenticated;
do $$ declare cid uuid:=current_setting('qa.cycle')::uuid;nd date:=current_setting('qa.newdue')::date;p jsonb;r jsonb;y int;next_due date;begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 -- Test check payments in every supported term and a legacy one-year request.
 foreach y in array array[1,2,3,4,5,6,7,8,9,10] loop
  p:=jsonb_build_object('id',gen_random_uuid(),'cycle_id',cid,'expected_due_on',nd,'expected_cents',1500,'years',y,'expected_total_cents',1500*y,'acknowledged',true);
  next_due:=(nd+make_interval(years=>y))::date;
  r:=public.btd90_preservation('check',p);
  if r->>'next_due'<>next_due::text or (r->>'amount_cents')::int<>1500*y or (r->>'payment_years')::int<>y then raise exception 'Check term % mismatch',y;end if;
  nd:=next_due;
 end loop;
 r:=public.btd90_preservation('cash',jsonb_build_object('id',gen_random_uuid(),'cycle_id',cid,'expected_due_on',nd,'expected_cents',1500,'acknowledged',true));
 if r->>'next_due'<>(nd+interval '1 year')::date::text then raise exception 'Legacy one-year flow';end if;
end $$;
reset role;
do $$ declare cid uuid:=current_setting('qa.cycle')::uuid;t date:=btd_commerce_test.v90_today();begin
 if (select count(*) from btd_commerce_test.v90_history where cycle_id=cid)<>12 or (select sum(amount_cents) from btd_commerce_test.v90_history where cycle_id=cid)<>94000 then raise exception 'Totals or count';end if;
 if exists(select from btd_commerce_test.v90_history where cycle_id=cid and actual_charge_cents<>0) or (select count(*) from public.staging_email_queue)<>current_setting('qa.outbox')::bigint then raise exception 'Actual charge or outbound queue';end if;
 if (select count(*) from btd_commerce_test.v90_cycles where memorial_id=current_setting('qa.memorial')::uuid)<>1 then raise exception 'Duplicate cycle';end if;
 update btd_commerce_test.v90_cycles set started_on=t-1100,due_on=t-735 where id=cid;
end $$;
set local role authenticated;
do $$ declare t date:=(now() at time zone 'America/Chicago')::date;r jsonb;begin
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 r:=public.btd90_preservation('cash',jsonb_build_object('id',gen_random_uuid(),'cycle_id',current_setting('qa.cycle'),'expected_due_on',t-735,'expected_cents',1500,'years',3,'expected_total_cents',4500,'acknowledged',true));
 if r->>'next_due'<>(t+interval '3 years')::date::text then raise exception 'Lapsed reactivation policy';end if;
end $$;
reset role;
-- Verify recovery copy preserves the new term and total.
create temporary table qa_v109_recovery as select * from btd_commerce_test.v90_history where cycle_id=current_setting('qa.cycle')::uuid;
do $$ begin
 if not exists(select from qa_v109_recovery where payment_years=10 and amount_cents=10000) or exists((select * from qa_v109_recovery) except (select * from btd_commerce_test.v90_history where cycle_id=current_setting('qa.cycle')::uuid)) then raise exception 'Recovery copy difference';end if;
end $$;
select 'PASS: multi-year cash/check 1–10, exact totals, retry, permissions, stale reminder suppression, all future windows and opt-in, readback, storage rate, legacy and lapse, zero charge/outbound, recovery copy' as result;
rollback;
