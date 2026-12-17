create or replace function btd_expansion_stage.action(op text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); req btd_expansion_stage.requests%rowtype; rid uuid; mid uuid; route uuid; did uuid;
 k uuid; name text; item text; n int; coins int; qty int; cents int; st text; details jsonb;
 agreements jsonb; versions jsonb; code text; scan text; expected text; j jsonb; wanted int; done int; unit_product text;
begin
 if not btd_expansion_stage.verified() then raise exception 'Verified staging account required' using errcode='42501'; end if;
 if not btd_expansion_stage.enabled() then raise exception 'Staging rehearsal disabled' using errcode='42501'; end if;
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>12000 then raise exception 'Invalid request'; end if;
 if op='catalog' then
   select coalesce(jsonb_object_agg(agreement_type||'_version',version),'{}') into versions from public.legal_agreement_versions where is_active;
   return jsonb_build_object('catalog',btd_expansion_stage.catalog(),'agreements',versions,'mode','simulation_only');
 elsif op='mine' then
   return jsonb_build_object('profiles',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.full_name,'published',m.is_published,'kind',m.legacy_kind,'route',btd_expansion_stage.my_route(m.id)) order by m.created_at desc) from public.memorials m where m.owner_id=u),'[]'),
   'requests',coalesce((select jsonb_agg(to_jsonb(r)-'customer_id'-'request_key' order by r.created_at desc) from (select * from btd_expansion_stage.requests where customer_id=u order by created_at desc limit 100) r),'[]'));
 elsif op='staff_snapshot' then
   if not btd_expansion_stage.staff() then raise exception 'Owner staff access required' using errcode='42501'; end if;
   return jsonb_build_object('mode','simulation_only','actual_charge_cents',0,
    'summary',coalesce((select jsonb_agg(to_jsonb(s)) from (select kind,count(*) as total,coalesce(sum(amount_cents),0) as quoted_cents from btd_expansion_stage.requests where stage not in ('declined','cancelled') group by kind) s),'[]'),
    'requests',coalesce((select jsonb_agg(to_jsonb(r)-'request_key'||jsonb_build_object('units',coalesce((select jsonb_agg(to_jsonb(x)-'request_id') from btd_expansion_stage.companion_units x where x.request_id=r.id),'[]'),'active_route',case when r.memorial_id is not null and exists(select from public.memorials m where m.id=r.memorial_id and m.owner_id=r.customer_id) then r.route_id else null end) order by r.created_at desc) from (select * from btd_expansion_stage.requests order by created_at desc limit 150) r),'[]'));
 elsif op in ('digital','companion','partner','partner_request','premium') then
   k:=(p->>'key')::uuid;
   if k is null or p->'ack' is distinct from 'true'::jsonb then raise exception 'Confirm fictional staging rehearsal first'; end if;
   perform pg_advisory_xact_lock(hashtextextended(u::text, 95));
   select * into req from btd_expansion_stage.requests where customer_id=u and request_key=k;
   if found then
     if req.kind<>op or req.details->'input' is distinct from (p-'key') then raise exception 'Request key already used'; end if;
     return to_jsonb(req)-'customer_id'-'request_key';
   end if;
   if (select count(*) from btd_expansion_stage.requests where customer_id=u and created_at>now()-interval '1 day')>=30 then raise exception 'Daily rehearsal limit reached';end if;
   details:=jsonb_build_object('input',p-'key');
   if op='digital' then
     if (select count(*) from btd_expansion_stage.requests where customer_id=u and kind='digital')>=3 then raise exception 'Three fictional digital rehearsals per account'; end if;
     name:=btrim(p->>'name');
     if name is null or char_length(name) not between 1 and 200 or name !~* '(test|practice|fictional)' then raise exception 'Enter a fictional name including TEST or Practice'; end if;
     select jsonb_object_agg(agreement_type||'_version',version) into versions from public.legal_agreement_versions where is_active;
     agreements:=p->'agreements';
     if versions is null or not (versions ?& array['terms_version','privacy_version','preservation_version','liability_version']) or not coalesce(agreements @> versions,false) or p->'agreements_ack' is distinct from 'true'::jsonb then raise exception 'Review the current draft agreements';end if;
     insert into public.memorials(owner_id,full_name,storage_plan_id,is_published,legacy_kind) values(u,name,'500MB',false,'memorial') returning id into mid;
     insert into public.memorial_public_settings(memorial_id) values(mid);
     -- A virtual route, not a physical NFC tag, inventory unit or activation-card order.
     insert into public.devices(serial_number,product_type,status,owner_id,memorial_id,activated_at,activation_code_used_at)
       values('DIGITAL-TEST-'||gen_random_uuid(),'digital_legacy','claimed',u,mid,now(),now()) returning id,public_id into did,route;
     insert into public.activation_agreements(device_id,user_id,terms_version,privacy_version,preservation_version,liability_version,terms_accepted,privacy_acknowledged,preservation_accepted,liability_accepted,backup_acknowledged)
       values(did,u,versions->>'terms_version',versions->>'privacy_version',versions->>'preservation_version',versions->>'liability_version',true,true,true,true,true);
     cents:=7999; st:='digital_ready'; 
   elsif op='companion' then
     mid:=(p->>'memorial')::uuid; route:=btd_expansion_stage.my_route(mid);
     if route is null then raise exception 'Select your own activated memorial' using errcode='42501'; end if;
     item:=p->>'product'; n:=(p->>'quantity')::int;
     if item is null or not (btd_expansion_stage.catalog()->'companion' ? item) or n is null or n not between 1 and 10 then raise exception 'Invalid keepsake selection'; end if;
     if item in ('family5','family10') then
       qty:=case item when 'family5' then 5 else 10 end; coins:=(p->>'coins')::int;
       if n<>1 or coins is null or coins not between 0 and qty then raise exception 'Select a valid coin and keychain mix';end if;
     else qty:=n;end if;
     cents:=((btd_expansion_stage.catalog()->'companion'->>item)::int)*n; st:='qa_pending';
     details:=details||jsonb_build_object('unit_count',qty);
   elsif op='partner' then
     name:=btrim(p->>'name');
     if name is null or char_length(name) not between 3 and 120 or name !~* '(test|practice|fictional)' then raise exception 'Enter a fictional funeral home name including TEST or Practice';end if;
     if exists(select from btd_expansion_stage.requests where customer_id=u and kind='partner' and stage in ('pending_review','approved')) then raise exception 'Existing application';end if;
     st:='pending_review';
   elsif op='partner_request' then
     if not exists(select from btd_expansion_stage.requests where customer_id=u and kind='partner' and stage='approved') then raise exception 'Approved partner required' using errcode='42501'; end if;
     if coalesce(p->>'product','') not in ('referral','wholesale','digital_activation','professional_subscription') then raise exception 'Invalid partner request'; end if;
     st:='quote_requested';
   else
     mid:=(p->>'memorial')::uuid;
     if not exists(select 1 from public.memorials m where m.id=mid and m.owner_id=u) then raise exception 'Select your own memorial' using errcode='42501';end if;
     item:=p->>'product';
     if item is null or not(btd_expansion_stage.catalog()->'premium' ? item) then raise exception 'Invalid service';end if;
     if length(coalesce(p->>'notes',''))>1000 then raise exception 'Notes too long';end if;
     cents:=(btd_expansion_stage.catalog()->'premium'->>item)::int;st:='received';
   end if;
   insert into btd_expansion_stage.requests(customer_id,request_key,kind,memorial_id,route_id,amount_cents,stage,details)
    values(u,k,op,mid,route,cents,st,details) returning * into req;
   insert into btd_expansion_stage.history(request_id,actor_id,event) values(req.id,u,'created_'||op);
   return to_jsonb(req)-'customer_id'-'request_key';
 elsif op in ('staff_update','verify_unit') then
   if not btd_expansion_stage.staff() then raise exception 'Owner staff access required' using errcode='42501'; end if;
   rid:=(p->>'id')::uuid;
   select * into req from btd_expansion_stage.requests where id=rid for update;
   if not found then raise exception 'Request unavailable';end if;
   if op='verify_unit' then
     if req.kind<>'companion' or req.stage<>'qa_pending' or not exists(select from public.memorials m join public.devices d on d.memorial_id=m.id where d.public_id=req.route_id and d.status='claimed' and d.owner_id=req.customer_id and m.owner_id=req.customer_id) then raise exception 'Companion QA unavailable';end if;
     expected:='https://beyondthedates.github.io/beyond-the-dates-staging/?device='||req.route_id;
     if p->>'nfc' is distinct from expected or p->>'qr' is distinct from expected or p->'qa' is distinct from 'true'::jsonb then raise exception 'QR/NFC route or physical QA mismatch';end if;
     code:=upper(btrim(p->>'serial'));unit_product:=p->>'product';item:=req.details->'input'->>'product';
     if code is null or code !~ '^TEST-[A-Z0-9-]{3,55}$' then raise exception 'Use unique TEST serial';end if;
     if item in ('family5','family10') then
       if unit_product not in ('coin','keychain') or unit_product is null then raise exception 'Invalid family unit';end if;
       coins:=(req.details->'input'->>'coins')::int;qty:=(req.details->>'unit_count')::int;
       wanted:=case unit_product when 'coin' then coins else qty-coins end;
     else
       if unit_product is distinct from item then raise exception 'Product mismatch';end if;
       wanted:=(req.details->>'unit_count')::int;
     end if;
     if (select count(*) from btd_expansion_stage.companion_units where request_id=rid and product=unit_product)>=wanted then raise exception 'All units of this product are verified';end if;
     insert into btd_expansion_stage.companion_units(request_id,product,serial) values(rid,unit_product,code);
     insert into btd_expansion_stage.history(request_id,actor_id,event) values(rid,u,'unit_verified');
     return jsonb_build_object('success',true);
   end if;
   st:=p->>'stage';
   if st=req.stage then return jsonb_build_object('success',true,'stage',st);end if;
   if req.kind='partner' and req.stage='pending_review' and st in ('approved','declined') then null;
   elsif req.kind='partner' and req.stage='approved' and st='revoked' then null;
   elsif req.kind='partner_request' and req.stage='quote_requested' and st in ('reviewed','declined') then null;
   elsif req.kind='premium' and req.stage='received' and st in ('in_progress','declined') then null;
   elsif req.kind='premium' and req.stage='in_progress' and st='review' then null;
   elsif req.kind='premium' and req.stage='review' and st='delivered' then
     if not exists(select from storage.objects o where o.bucket_id='btd-staging-premium' and o.name= req.customer_id::text||'/'||req.id::text||'/result') then raise exception 'Upload reviewed result first';end if;
   elsif req.kind='companion' and req.stage='qa_pending' and st='packed' then
     if p->'packed' is distinct from 'true'::jsonb or (select count(*) from btd_expansion_stage.companion_units where request_id=rid)<>(req.details->>'unit_count')::int then raise exception 'Complete unit QA and packing confirmation';end if;
   elsif req.kind='companion' and req.stage='packed' and st='shipped_test' then
     if coalesce(p->>'tracking','') !~ '^TEST-[A-Z0-9-]{3,55}$' then raise exception 'Use mock TEST tracking only';end if;
     req.details:=req.details||jsonb_build_object('tracking',p->>'tracking');
   elsif req.kind='companion' and req.stage='shipped_test' and st='delivered_test' then null;
   else raise exception 'Invalid transition';end if;
   if req.kind='companion' and not exists(select from public.memorials m join public.devices d on d.memorial_id=m.id where m.id=req.memorial_id and m.owner_id=req.customer_id and d.public_id=req.route_id and d.status='claimed' and d.owner_id=req.customer_id) then raise exception 'Memorial ownership or route changed';end if;
   update btd_expansion_stage.requests set stage=st,details=req.details,updated_at=now() where id=rid;
   insert into btd_expansion_stage.history(request_id,actor_id,event) values(rid,u,st);
   return jsonb_build_object('success',true,'stage',st);
 end if;
 raise exception 'Unknown operation';
end $$;

