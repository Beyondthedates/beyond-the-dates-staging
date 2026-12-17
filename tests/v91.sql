begin;
-- Fictional direct retail only. Each test rolls back.
do $$ declare staff uuid; q jsonb; bad jsonb; oid uuid; m jsonb; begin
 select user_id into strict staff from btd_commerce_test.staff limit 1;
 perform set_config('request.jwt.claim.sub',staff::text,true);
 q:=jsonb_build_object('request_id',gen_random_uuid(),'channel','online','outcome','approved','acknowledged',true,'shared',true,
  'service','family','service_verified',true,'lines','[{"sku":"coin","plan":"500MB","qty":1},{"sku":"dove","plan":"500MB","qty":1}]'::jsonb);
 foreach bad in array array['{"channel":"partner_cash"}'::jsonb,'{"service":"false"}','{"service_verified":false}','{"service_verified":null}','{"service_discount_cents":5000}','{"customer_profile":"partner"}'] loop
  begin perform public.btd74_console('create_order',q||bad);raise exception 'invalid discount accepted' using errcode='XX000';exception when raise_exception then null;end;
 end loop;
 oid:=(public.btd74_console('create_order',q)->>'order_id')::uuid;
 if not exists(select from btd_commerce_test.orders where id=oid and annual_cents=1000 and subtotal_cents=18900 and service_discount_cents=2100)
 or public.btd74_console('create_order',q)->>'duplicate'<>'true' or btd_commerce_test.preview_body(oid,'confirmation') not like '%-$21.00%' then raise exception 'shared order';end if;
 m:=public.btd74_console('snapshot')->'metrics';
 if (m->>'service_savings')::int<2100 or (m->>'service_family_orders')::int<1 then raise exception 'metrics';end if;
 q:=q||jsonb_build_object('request_id',gen_random_uuid(),'service','self','outcome','declined');
 perform public.btd74_console('create_order',q);
 if (public.btd74_console('snapshot')->'metrics'->>'service_savings') is distinct from (m->>'service_savings') then raise exception 'declined counted';end if;
end $$;

-- Rehearse secure reactivation with two shared devices and a second private memorial.
do $$ declare u uuid:=gen_random_uuid(); d uuid; m uuid; cid uuid; t date:=btd_commerce_test.v90_today();
 staff uuid; owner_req jsonb; pay jsonb; z jsonb; route text; method text; published boolean;begin
 select user_id into strict staff from btd_commerce_test.staff limit 1;
 insert into auth.users(id,email,email_confirmed_at,is_anonymous) values(u,u::text||'@example.invalid',now(),false);
 foreach route in array array['email','phone'] loop
  published:=route='email';
  perform set_config('request.jwt.claim.sub',u::text,true);
  insert into public.memorials(owner_id,full_name,storage_plan_id) values(u,'Support fixture','500MB') returning id into m;
  for j in 1..2 loop
   d:=gen_random_uuid();
   insert into public.devices(serial_number,public_id,product_type,status,owner_id,activation_code_hash,activated_at,activation_code_used_at,memorial_id)
   values('TEST-'||d,d,'dove','claimed',u,extensions.crypt('TEST-'||d,extensions.gen_salt('bf')),now(),now(),m);
  end loop;
  insert into public.memorial_public_settings(memorial_id,show_biography) values(m,false) on conflict do nothing;
  if published then perform public.set_memorial_publication(m,true);end if;
  update btd_commerce_test.v90_cycles set started_on=t-456,due_on=t-91 where memorial_id=m returning id into strict cid;
  owner_req:=jsonb_build_object('cycle_id',cid,'expected_due_on',t-91,'route',route,'autopay_info',true);
  pay:=jsonb_build_object('id',gen_random_uuid(),'cycle_id',cid,'expected_due_on',t-91,'expected_cents',1000,'acknowledged',true);
  method:=case when published then 'hosted_test' else 'phone_test' end;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  begin perform public.btd90_preservation('request_support',owner_req);raise exception 'cross account request' using errcode='XX000';exception when insufficient_privilege then null;end;
  begin perform public.btd90_preservation(method,pay);raise exception 'no request' using errcode='XX000';exception when raise_exception then null;end;
  perform set_config('request.jwt.claim.sub',u::text,true);
  begin perform public.btd90_preservation('request_support',owner_req||'{"card":"reject"}'::jsonb);raise exception 'arbitrary fields' using errcode='XX000';exception when raise_exception then null;end;
  perform public.btd90_preservation('request_support',owner_req);
  perform public.btd90_preservation('request_support',owner_req);
  if (select count(*) from btd_commerce_test.v91_requests where cycle_id=cid)<>1 or not btd_commerce_test.v91_suspended(m) then raise exception 'request bypass or duplicate';end if;
  begin perform public.btd90_preservation(method,pay);raise exception 'self paid' using errcode='XX000';exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub',staff::text,true);
  z:=public.btd90_preservation('snapshot');
  if not exists(select from jsonb_array_elements(z->'accounts') e where e->>'id'=cid::text and e->'request'->>'route'=route and e->'request'->>'autopay_info'='true') then raise exception 'staff request missing';end if;
  begin perform public.btd90_preservation(case when published then 'phone_test' else 'hosted_test' end,pay);raise exception 'route mismatch' using errcode='XX000';exception when raise_exception then null;end;
  if public.btd90_preservation(method,pay)->>'actual_charge_cents'<>'0' or public.btd90_preservation(method,pay)->>'duplicate'<>'true' then raise exception 'payment or duplicate';end if;
  if btd_commerce_test.v91_suspended(m) or exists(select from public.devices dv cross join lateral public.lookup_device(dv.public_id) r where dv.memorial_id=m and r.portal_status<>case when published then 'memorial_available' else 'private' end)
  or exists(select from jsonb_array_elements(public.btd90_preservation('snapshot')->'accounts') e where e->>'id'=cid::text and e->'request'<>'null'::jsonb) then raise exception 'restore mismatch';end if;
 end loop;
end $$;
rollback;
