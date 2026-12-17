-- Beyond the Dates • V91 • staging only. No live provider, sender or charging.
select btd_commerce_test.v90_guard();
alter table btd_commerce_test.orders add column service_discount_cents int not null default 0
 check(service_discount_cents>=0 and (service_discount_cents=0 or (channel='online' and customer_profile='jordan'
 and (request_payload->>'service' in ('self','family')) is true and (request_payload->'service_verified'='true'::jsonb) is true
 and service_discount_cents=(subtotal_cents+service_discount_cents+5)/10)));

CREATE OR REPLACE FUNCTION btd_commerce_test.console(action text, p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
<<work>>
declare saved int:=0; shared boolean; root_id uuid; schedule uuid; actor uuid:=auth.uid(); o btd_commerce_test.orders%rowtype; l record; v jsonb; x jsonb; n integer; s integer:=0; a integer:=0; totalqty integer:=0; sku text; plan text; qty integer; r uuid; orderid uuid; expected integer; channel text; outcome text; newid uuid; draft_kind text; device btd_commerce_test.inventory%rowtype; expected_url text; passed boolean; next_state text; phase text; profile text; carrier text; tracking text; serials jsonb; matched integer;
begin
 if not btd_commerce_test.management_allowed('owner_security') or not exists(select 1 from btd_commerce_test.staff st where st.user_id=actor) then raise exception 'Staff access required' using errcode='42501'; end if;
 if p is null or jsonb_typeof(p)<>'object' then raise exception 'Invalid request'; end if;
 if action='snapshot' then
  return jsonb_build_object('staff',true,'mode','simulation_only',
   'products',(select coalesce(jsonb_agg(to_jsonb(t) order by t.sku),'[]'::jsonb) from btd_commerce_test.products t),
   'plans',(select coalesce(jsonb_agg(to_jsonb(t) order by t.upgrade_cents),'[]'::jsonb) from btd_commerce_test.plans t),
   'metrics',(select jsonb_build_object('orders',count(*),
 'service_orders',count(*) filter(where t.outcome='approved' and t.service_discount_cents>0),
 'service_family_orders',count(*) filter(where t.outcome='approved' and t.service_discount_cents>0 and t.request_payload->>'service'='family'),
 'service_savings',coalesce(sum(t.service_discount_cents) filter(where t.outcome='approved'),0),'approved',count(*) filter(where t.outcome='approved'),'simulated_sales_cents',coalesce(sum(t.subtotal_cents) filter(where t.outcome='approved'),0),'actual_charge_cents',0,'awaiting_assignment',count(*) filter(where t.status='awaiting_assignment'),'owner_unread',count(*) filter(where t.owner_notified_at is not null and t.owner_read_at is null)) from btd_commerce_test.orders t),
   'stock',(select coalesce(jsonb_agg(to_jsonb(t) order by t.sku),'[]'::jsonb) from (select pr.sku,pr.label,count(i.id) filter(where i.line_id is null and i.qa_state='ready' and not exists(select 1 from btd_commerce_test.replacement_fulfillments rf where rf.stock_id=i.id)) available,count(i.id) filter(where i.line_id is not null or exists(select 1 from btd_commerce_test.replacement_fulfillments rf where rf.stock_id=i.id)) assigned,count(i.id) filter(where i.line_id is null and i.qa_state<>'ready') pending_qa,count(i.id) filter(where i.line_id is null and i.qa_state='quarantined') quarantined from btd_commerce_test.products pr left join btd_commerce_test.inventory i on i.sku=pr.sku group by pr.sku,pr.label)t),
   'orders',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb) from (select ord.id,coalesce((ord.request_payload->>'shared')::boolean,false) shared, 'TEST-'||ord.id::text as order_number,ord.created_at,ord.channel,ord.outcome,ord.status,ord.service_discount_cents,ord.request_payload->>'service' as service,ord.subtotal_cents,ord.annual_cents,ord.actual_charge_cents,ord.customer_profile,ord.packed_at,ord.carrier,ord.tracking_reference,ord.shipped_at,ord.delivered_at,ord.owner_notified_at,ord.owner_read_at,
    (select coalesce(jsonb_agg(jsonb_build_object('serial',inv.serial,'sku',inv.sku,'qa_state',inv.qa_state,'schedule',rl.renewal_id,'claimed_at',rl.claimed_at,'reference',case when ord.status='delivered' and rl.claimed_at is null then inv.mock_activation_reference end) order by inv.serial),'[]'::jsonb) from btd_commerce_test.inventory inv join btd_commerce_test.lines il on il.id=inv.line_id left join btd_commerce_test.rehearsal_links rl on rl.id=inv.id where il.order_id=ord.id) as assigned_units,(select jsonb_agg(jsonb_build_object('sku',ln.sku,'plan',ln.plan,'qty',ln.qty,'base_cents',ln.base_cents,'upgrade_cents',ln.upgrade_cents,'annual_cents',ln.annual_cents) order by ln.sku,ln.plan) from btd_commerce_test.lines ln where ln.order_id=ord.id) as lines from btd_commerce_test.orders ord order by ord.created_at desc limit 100)t),
   'inventory',(select coalesce(jsonb_agg(to_jsonb(t) order by t.serial),'[]'::jsonb) from (select i.serial,i.sku,coalesce(ln.order_id,sc.order_id) order_id,rf.id replacement_case,i.mock_activation_reference,i.qa_state,i.qa_prechecked_at,i.qa_ready_at,i.qa_updated_at from btd_commerce_test.inventory i left join btd_commerce_test.lines ln on ln.id=i.line_id left join btd_commerce_test.replacement_fulfillments rf on rf.stock_id=i.id left join btd_commerce_test.support_cases sc on sc.id=rf.id order by i.serial limit 200)t),
   'renewals',(select coalesce(jsonb_agg(to_jsonb(t) order by t.due_on),'[]'::jsonb) from (select coalesce(pa.due_on,rn.due_on) due_on,coalesce(pa.annual_cents,rn.annual_cents) annual_cents,rn.state,i.serial,ln.order_id from btd_commerce_test.renewals rn left join btd_commerce_test.preservation_accounts pa on pa.renewal_id=rn.id join btd_commerce_test.inventory i on i.id=rn.inventory_id join btd_commerce_test.lines ln on ln.id=i.line_id order by rn.due_on,rn.id limit 100)t),
   'outbox',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb) from (select m.order_id,m.kind,m.recipient,m.subject,m.body,m.state,m.created_at from btd_commerce_test.outbox m order by m.created_at desc limit 100)t),
   'events',(select coalesce(jsonb_agg(to_jsonb(t) order by t.id desc),'[]'::jsonb) from (select e.id,e.action,e.order_id,e.created_at from btd_commerce_test.events e order by e.id desc limit 100)t));
 elsif action='add_inventory' then
  sku:=p->>'sku'; n:=(p->>'qty')::integer;
  if n is null or n not between 1 and 20 or not exists(select 1 from btd_commerce_test.products pr where pr.sku=work.sku) then raise exception 'Choose a product and 1–20 fictional units';end if;
  -- Each serial is fictional and cannot be accepted by the actual activation system.
  insert into btd_commerce_test.inventory(serial,sku) select 'TEST-INV-'||gen_random_uuid()::text,work.sku from generate_series(1,n);
  insert into btd_commerce_test.events(actor,action) values(actor,'added fictional inventory: '||n::text);
  return jsonb_build_object('added',n);
 elsif action in ('qa_precheck','qa_final','qa_reset') then
  select i.* into device from btd_commerce_test.inventory i where i.serial=p->>'serial' for update;
  if not found or device.serial !~ '^TEST-INV-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Valid fictional serial required';end if;
  if device.line_id is not null or exists(select 1 from btd_commerce_test.replacement_fulfillments rf where rf.stock_id=device.id) then raise exception 'Assigned fictional units cannot be changed in manufacturing QA';end if;
  expected_url:='https://beyondthedates.github.io/beyond-the-dates-staging/operations-qr-test.html?s='||substr(device.serial,10);
  if action='qa_reset' then
   if device.qa_state not in ('quarantined','prechecked','ready') then raise exception 'Unit already awaiting precheck';end if;
   passed:=true;next_state:='pending';phase:='reset for complete retest';
  else
   if action='qa_precheck' and device.qa_state<>'pending' then raise exception 'Reset the unit before repeating precheck';end if;
   if action='qa_final' and device.qa_state<>'prechecked' then raise exception 'Precasting QA required before final QA';end if;
   if p->'inspected' is distinct from 'true'::jsonb then raise exception 'Inspection confirmation required';end if;
   passed:=coalesce(btrim(p->>'qr_url')=expected_url and btrim(p->>'nfc_url')=expected_url and btrim(p->>'label_serial')=device.serial,false);
   phase:=case when action='qa_precheck' then 'pre-cast' else 'post-cure and package' end;
   next_state:=case when not passed then 'quarantined' when action='qa_precheck' then 'prechecked' else 'ready' end;
  end if;
  update btd_commerce_test.inventory i set qa_state=next_state,
   qa_prechecked_at=case when next_state='prechecked' then now() when next_state='ready' then device.qa_prechecked_at else null end,
   qa_ready_at=case when next_state='ready' then now() else null end,qa_updated_at=now()
   where i.id=device.id;
  insert into btd_commerce_test.events(actor,action) values(actor,'QA '||phase||': '||next_state||' · '||device.serial);
  return jsonb_build_object('passed',passed,'qa_state',next_state,'serial',device.serial,'simulation_only',true);
 elsif action='create_order' then
  r:=(p->>'request_id')::uuid;
  if r is null then raise exception 'Request ID required';end if;
  perform pg_advisory_xact_lock(hashtextextended(r::text,741));
  select * into o from btd_commerce_test.orders where request_id=r;
  if found then
   if o.created_by<>actor or o.request_payload<>p then raise exception 'Request ID already used for a different order';end if;
   return jsonb_build_object('order_id',o.id,'duplicate',true);
  end if;
  channel:=p->>'channel';outcome:=p->>'outcome';v:=p->'lines';
  if (p - array['request_id','channel','outcome','acknowledged','lines','customer_profile','shared','service','service_verified']) <> '{}'::jsonb then raise exception 'Unexpected test order fields';end if;
  profile:=coalesce(p->>'customer_profile',case when channel='partner_cash' then 'partner' else 'jordan' end);
  if profile not in ('jordan','partner') then raise exception 'Only predefined fictional customer profiles are allowed';end if;
  if channel is null or channel not in ('online','partner_cash') or outcome is null or outcome not in ('approved','declined','cancelled') or p->'acknowledged' is distinct from 'true'::jsonb then raise exception 'Invalid simulation channel, outcome or acknowledgment';end if;
  if jsonb_typeof(v) is distinct from 'array' or jsonb_array_length(v) not between 1 and 10 then raise exception 'Choose 1–10 order lines';end if;
  if p ? 'shared' and jsonb_typeof(p->'shared') is distinct from 'boolean' then raise exception 'Invalid grouping';end if;
  shared:=coalesce((p->>'shared')::boolean,false);
  for x in select value from jsonb_array_elements(v) loop
   if jsonb_typeof(x) is distinct from 'object' or (x - array['sku','plan','qty']) <> '{}'::jsonb then raise exception 'Invalid line fields';end if;
   sku:=x->>'sku';plan:=x->>'plan';qty:=(x->>'qty')::integer;
   if qty is null or qty not between 1 and 10 then raise exception 'Invalid quantity';end if;
   select pr.base_cents,pl.upgrade_cents,pl.annual_cents into l from btd_commerce_test.products pr cross join btd_commerce_test.plans pl where pr.sku=work.sku and pl.code=work.plan;
   if not found then raise exception 'Invalid product or plan';end if;
   if shared and plan is distinct from (v->0->>'plan') then raise exception 'Choose one storage plan for a shared memorial'; end if;
   n:=case when shared then (totalqty=0)::integer else qty end;
   s:=s+l.base_cents*qty+l.upgrade_cents*n;
   a:=a+l.annual_cents*n;
   totalqty:=totalqty+qty;
   if totalqty>10 then raise exception 'Maximum 10 units per rehearsal';end if;
  end loop;
  if p ? 'service' or p ? 'service_verified' then
   if work.channel<>'online' or profile<>'jordan' or coalesce(p->>'service','') not in ('self','family')
     or p->'service_verified' is distinct from 'true'::jsonb then raise exception 'Confirm eligible service for a direct retail order';end if;
   saved:=(s+5)/10;
   s:=s-saved;
  end if;
  insert into btd_commerce_test.orders(service_discount_cents,request_id,created_by,request_payload,channel,outcome,status,subtotal_cents,annual_cents,customer_profile,owner_notified_at)
  values(saved,r,actor,p,work.channel,work.outcome,case when work.outcome='approved' then 'awaiting_assignment' else work.outcome end,s,a,profile,case when work.outcome='approved' then now() else null end) returning id into orderid;
  n:=1;
  for x in select value from jsonb_array_elements(v) loop
   insert into btd_commerce_test.lines(order_id,sku,plan,qty,base_cents,upgrade_cents,annual_cents)
   select orderid,pr.sku,pl.code,(x->>'qty')::integer,pr.base_cents,pl.upgrade_cents*n,pl.annual_cents*n from btd_commerce_test.products pr cross join btd_commerce_test.plans pl where pr.sku=x->>'sku' and pl.code=x->>'plan';
   if shared then n:=0;end if;
  end loop;
  insert into btd_commerce_test.events(actor,order_id,action) values(actor,orderid,'simulated '||outcome);
  if outcome='approved' then insert into btd_commerce_test.outbox(order_id,kind,subject,body) values(orderid,'confirmation','STAGING: test order confirmation','Fictional order TEST-'||orderid::text||'. No money charged, no shipping, no actual activation.');end if;
  return jsonb_build_object('order_id',orderid,'subtotal_cents',s,'annual_cents',a,'actual_charge_cents',0,'duplicate',false);
 elsif action='claim_preview' then
  if p->'confirmed' is distinct from 'true'::jsonb then raise exception 'Confirm the simulated claim';end if;
  select rl.renewal_id,i.id into schedule,root_id
    from btd_commerce_test.orders ord join btd_commerce_test.lines ln on ln.order_id=ord.id
    join btd_commerce_test.inventory i on i.line_id=ln.id join btd_commerce_test.rehearsal_links rl on rl.id=i.id
    where ord.id=(p->>'order_id')::uuid and ord.status='delivered' and ord.outcome='approved'
    and i.serial=p->>'serial' and i.mock_activation_reference=p->>'reference' and rl.claimed_at is null for update of rl;
  if not found then raise exception 'Mock claim unavailable or already used';end if;
  update btd_commerce_test.rehearsal_links set claimed_at=now() where id=root_id;
  insert into btd_commerce_test.events(actor,order_id,action) values(actor,(p->>'order_id')::uuid,'mock memorial linked');
  return jsonb_build_object('simulation_only',true,'mock_memorial',schedule,'actual_charge_cents',0);
 elsif action in ('assign','ship','deliver','preview_renewal','pack','set_customer','mark_owner_read') then
  orderid:=(p->>'order_id')::uuid;
  select * into o from btd_commerce_test.orders ord where ord.id=orderid for update;
  if not found or o.outcome<>'approved' then raise exception 'Only approved fictional orders may be fulfilled';end if;
  if action='mark_owner_read' then
   if o.owner_notified_at is null then raise exception 'No owner notification for this historical order';end if;
   update btd_commerce_test.orders set owner_read_at=coalesce(owner_read_at,now()) where id=orderid;
   return jsonb_build_object('order_id',orderid,'simulation_only',true);
  elsif action='set_customer' then
   if o.status not in ('awaiting_assignment','assigned') or o.packed_at is not null then raise exception 'Customer profile locked after packing';end if;
   profile:=p->>'customer_profile';
   if profile is null or profile not in ('jordan','partner') then raise exception 'Only predefined fictional customer profiles are allowed';end if;
   update btd_commerce_test.orders set customer_profile=profile where id=orderid;
   insert into btd_commerce_test.events(actor,order_id,action) values(actor,orderid,'fictional customer profile selected');
   return jsonb_build_object('order_id',orderid,'simulation_only',true);
  elsif action='pack' then
   if o.status<>'assigned' or o.packed_at is not null then raise exception 'Assign QA-ready fictional stock before packing; already packed orders are locked';end if;
   if o.customer_profile is null then raise exception 'Select a fictional customer profile before packing';end if;
   if p->'inspected' is distinct from 'true'::jsonb then raise exception 'Confirm packing inspection';end if;
   serials:=p->'serials';
   if jsonb_typeof(serials) is distinct from 'array' or jsonb_array_length(serials) not between 1 and 10 then raise exception 'Enter all assigned package serials';end if;
   select coalesce(sum(ln.qty),0) into expected from btd_commerce_test.lines ln where ln.order_id=orderid;
   select count(*) into n from btd_commerce_test.inventory i join btd_commerce_test.lines ln on ln.id=i.line_id where ln.order_id=orderid and i.qa_state='ready';
   select count(distinct x.value) into matched from jsonb_array_elements_text(serials) x(value) join btd_commerce_test.inventory i on i.serial=x.value join btd_commerce_test.lines ln on ln.id=i.line_id where ln.order_id=orderid and i.qa_state='ready';
   if n<>expected or matched<>expected or jsonb_array_length(serials)<>expected then raise exception 'Packing serials must exactly match all assigned QA-ready units';end if;
   update btd_commerce_test.orders set packed_at=now() where id=orderid;
   insert into btd_commerce_test.events(actor,order_id,action) values(actor,orderid,'packing verified: '||expected::text||' fictional unit(s)');
   return jsonb_build_object('order_id',orderid,'simulation_only',true);
  elsif action='assign' then
   if o.status<>'awaiting_assignment' then raise exception 'Order is not awaiting assignment';end if;
   for l in select ln.* from btd_commerce_test.lines ln where ln.order_id=orderid order by ln.sku,ln.plan loop
    with available as (select i.id from btd_commerce_test.inventory i where i.sku=l.sku and i.line_id is null and i.qa_state='ready' and not exists(select 1 from btd_commerce_test.replacement_fulfillments rf where rf.stock_id=i.id) order by i.serial limit l.qty for update skip locked)
    update btd_commerce_test.inventory i set line_id=l.id,assigned_at=now(),mock_activation_reference='MOCK-NOT-A-CODE-'||gen_random_uuid()::text from available av where i.id=av.id;
    get diagnostics expected=row_count;
    if expected<>l.qty then raise exception 'Insufficient QA-ready fictional stock; nothing assigned';end if;
   end loop;
   shared:=coalesce((o.request_payload->>'shared')::boolean,false);
   schedule:=null;
   for l in select i.id,ln.annual_cents from btd_commerce_test.inventory i join btd_commerce_test.lines ln on ln.id=i.line_id where ln.order_id=orderid order by ln.annual_cents desc,i.serial loop
    if not shared or schedule is null then
     insert into btd_commerce_test.renewals(inventory_id,due_on,annual_cents)
     values(l.id,((o.created_at at time zone 'America/Chicago')::date+interval '1 year')::date,l.annual_cents) returning id into schedule;
    end if;
    insert into btd_commerce_test.rehearsal_links(id,renewal_id) values(l.id,schedule);
   end loop;
   update btd_commerce_test.orders set status='assigned' where id=orderid;
   draft_kind:='assigned';
  elsif action='ship' then
   if o.status<>'assigned' then raise exception 'Assign fictional inventory first';end if;
   if exists(select 1 from btd_commerce_test.inventory i join btd_commerce_test.lines ln on ln.id=i.line_id where ln.order_id=orderid and i.qa_state<>'ready') then raise exception 'All assigned units must pass final manufacturing QA before shipping';end if;
   if o.packed_at is null then raise exception 'Complete packing verification before shipment';end if;
   carrier:=p->>'carrier';tracking:=btrim(p->>'tracking_reference');
   if carrier is null or carrier not in ('usps','ups','fedex','pickup','other') or tracking is null or tracking !~ '^TEST-[A-Z0-9-]{4,40}$' then raise exception 'Choose a mock carrier and TEST-only tracking reference';end if;
   update btd_commerce_test.orders set status='shipped',carrier=work.carrier,tracking_reference=tracking,shipped_at=now() where id=orderid;draft_kind:='shipped';
  elsif action='deliver' then
   if o.status<>'shipped' then raise exception 'Mark fictional shipment first';end if;
   if p->'confirmed' is distinct from 'true'::jsonb then raise exception 'Confirm simulated delivery';end if;
   update btd_commerce_test.orders set status='delivered',delivered_at=now() where id=orderid;draft_kind:='delivered';
  else
   if not exists(select 1 from btd_commerce_test.renewals rn left join btd_commerce_test.preservation_accounts pa on pa.renewal_id=rn.id join btd_commerce_test.inventory i on i.id=rn.inventory_id join btd_commerce_test.lines ln on ln.id=i.line_id where ln.order_id=orderid) then raise exception 'Assign inventory before previewing renewal';end if;
   draft_kind:='renewal_reminder';
  end if;
  insert into btd_commerce_test.outbox(order_id,kind,subject,body) values(orderid,draft_kind,'STAGING: '||replace(draft_kind,'_',' '),'Fictional order TEST-'||orderid::text||'. Preview only. No message sent and no actual payment, shipment or activation.') on conflict(order_id,kind) do nothing;
  insert into btd_commerce_test.events(actor,order_id,action) values(actor,orderid,action);
  return jsonb_build_object('order_id',orderid,'action',action,'simulation_only',true);
 else raise exception 'Unknown console action';end if;
end $function$;

CREATE OR REPLACE FUNCTION btd_commerce_test.preview_body(p_order_id uuid, p_kind text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select 'STAGING ONLY — NO PAYMENT OR MESSAGE SENT' || E'\n\n' ||
 case p_kind when 'confirmation' then 'Your fictional order has been recorded.' when 'assigned' then 'Fictional inventory has been assigned. No actual device was activated.' when 'shipped' then 'Mock shipment recorded. Nothing has shipped.' when 'delivered' then 'Mock delivery recorded.' when 'renewal_reminder' then 'This is an illustrative preservation renewal reminder; no payment is due.' else 'Test preview.' end || E'\n\n' ||
 'Order TEST-' || o.id::text || E'\n' ||
 'Channel: ' || replace(o.channel,'_',' ') || E'\n' ||
 (select string_agg(pr.label || ' × ' || ln.qty::text || ' — ' || ln.plan || ' — $' || to_char((ln.base_cents*ln.qty+ln.upgrade_cents*case when o.request_payload->>'shared'='true' then 1 else ln.qty end)::numeric/100,'FM999999990.00'),E'\n' order by ln.sku,ln.plan) from btd_commerce_test.lines ln join btd_commerce_test.products pr on pr.sku=ln.sku where ln.order_id=o.id) || E'\n\n' ||
 case when o.service_discount_cents>0 then 'Honoring Those Who Serve (10%)  -$'||to_char(o.service_discount_cents::numeric/100,'FM999999990.00')||E'\n' else '' end ||
 'Illustrative order subtotal: $' || to_char(o.subtotal_cents::numeric/100,'FM999999990.00') || E'\n' ||
 'Actual charge: $0.00' || E'\n' ||
 'Illustrative annual preservation after first 12 months: $' || to_char(o.annual_cents::numeric/100,'FM999999990.00') || E'\n' ||
 case when p_kind='renewal_reminder' then 'Example renewal date: '||coalesce((select min(coalesce(pa.due_on,rn.due_on))::text from btd_commerce_test.renewals rn left join btd_commerce_test.preservation_accounts pa on pa.renewal_id=rn.id join btd_commerce_test.inventory i on i.id=rn.inventory_id join btd_commerce_test.lines ln on ln.id=i.line_id where ln.order_id=o.id),'not assigned')||E'\n' else '' end ||
 case when o.customer_profile='jordan' then 'Fictional recipient: Jordan Example, 123 Example Lane, Sample City, MS 00000' || E'\n' when o.customer_profile='partner' then 'Fictional recipient: Casey Example, 456 Training Road, Sample City, MS 00000' || E'\n' else '' end ||
 case when p_kind in ('shipped','delivered') and o.tracking_reference is not null then 'Mock carrier: '||upper(o.carrier)||' · Reference: '||o.tracking_reference||E'\n' else '' end ||
 E'\nNo real order, billing agreement, shipment, subscription, activation code, or customer email exists.\nBeyond the Dates — staging.'
from btd_commerce_test.orders o where o.id=p_order_id;
$function$;

-- One server rule for every claimed device. The V90 status code is retained for upload compatibility.
create function btd_commerce_test.v91_suspended(mid uuid) returns boolean language sql stable
 set search_path='' as $$
 select exists(select from btd_commerce_test.v90_cycles c where c.memorial_id=mid
 and btd_commerce_test.v90_status(c.due_on,c.extended_until,btd_commerce_test.v90_today())='uploads_paused')
$$;
revoke all on function btd_commerce_test.v91_suspended(uuid) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.lookup_device(p_public_id uuid)
 RETURNS TABLE(portal_status text, memorial_public_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT
        CASE
            WHEN d.status = 'disabled'
                THEN 'unavailable'
            WHEN d.status = 'unclaimed'
                THEN 'activation_required'
            WHEN d.status='claimed' AND m.is_published AND btd_commerce_test.v91_suspended(m.id)
                THEN 'suspended'
            WHEN m.is_published = true
                THEN 'memorial_available'
            ELSE 'private'
        END,
        CASE
            WHEN d.status = 'claimed'
                AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
                THEN m.id
            ELSE NULL::UUID
        END
    FROM public.devices d
    LEFT JOIN public.memorials m
        ON d.memorial_id = m.id
    WHERE d.public_id = p_public_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_memorial(p_device_public_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT jsonb_build_object(

        'full_name', m.full_name,
        'tribute', s.tribute,

        'birth_date',
            CASE WHEN s.show_dates
            THEN m.birth_date ELSE NULL END,

        'death_date',
            CASE WHEN s.show_dates
            THEN m.death_date ELSE NULL END,

        'biography',
            CASE WHEN s.show_biography
            THEN m.biography ELSE NULL END,

        'show_featured_photo',
            s.show_featured_photo,

        'show_timeline',
            s.show_timeline,

        'show_photographs',
            s.show_photographs,

        'show_videos',
            s.show_videos,

        'show_voice_recordings',
            s.show_voice_recordings,

        'allow_candles',
            s.allow_candles,

        'allow_visitor_memories',
            s.allow_visitor_memories,

        'timeline',
            CASE WHEN s.show_timeline THEN (
                SELECT COALESCE(
                    jsonb_agg(
                        jsonb_build_object(
                            'title', t.title,
                            'description', t.description,
                            'event_date', t.event_date,
                            'event_year', t.event_year,
                            'date_precision', t.date_precision
                        )
                        ORDER BY
                            t.event_year,
                            t.event_date NULLS LAST,
                            t.created_at
                    ),
                    '[]'::jsonb
                )
                FROM public.memorial_timeline t
                WHERE t.memorial_id = m.id
            )
            ELSE '[]'::jsonb END,

        'final_resting_place', (
            SELECT to_jsonb(b)
            FROM public.get_public_burial_location(
                p_device_public_id
            ) b
        ),

        'related_memorials', (
            SELECT COALESCE(
                jsonb_agg(
                    jsonb_build_object(
                        'device_public_id',
                            c.related_device_public_id,
                        'relationship',
                            c.relationship,
                        'full_name',
                            r.full_name
                    )
                    ORDER BY r.full_name
                ),
                '[]'::jsonb
            )
            FROM public.get_public_memorial_connections(
                p_device_public_id
            ) c
            JOIN public.devices rd
                ON rd.public_id = c.related_device_public_id
            JOIN public.memorials r
                ON r.id = rd.memorial_id
        )

    )

    FROM public.devices d

    JOIN public.memorials m
        ON m.id = d.memorial_id

    JOIN public.memorial_public_settings s
        ON s.memorial_id = m.id

    WHERE d.public_id = p_device_public_id
      AND d.status = 'claimed'
      AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
      AND s.published_at IS NOT NULL;

$function$;

CREATE OR REPLACE FUNCTION public.get_public_memorial_media(p_device_public_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'media_id', g.id,
                'media_type', g.media_type,
                'title', g.title,
                'caption', g.caption,
                'memory_date', g.memory_date
            )
            ORDER BY
                g.memory_date NULLS LAST,
                g.created_at,
                g.id
        ),
        '[]'::jsonb
    )

    FROM public.devices d

    JOIN public.memorials m
        ON m.id = d.memorial_id

    JOIN public.memorial_public_settings s
        ON s.memorial_id = m.id

    JOIN public.memorial_gallery g
        ON g.memorial_id = m.id

    WHERE d.public_id = p_device_public_id
      AND d.status = 'claimed'
      AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
      AND s.published_at IS NOT NULL
      AND g.is_public = true

      AND (
          (
              g.media_type = 'photo'
              AND s.show_photographs = true
          )
          OR
          (
              g.media_type = 'video'
              AND s.show_videos = true
          )
          OR
          (
              g.media_type = 'audio'
              AND s.show_voice_recordings = true
          )
      );

$function$;

CREATE OR REPLACE FUNCTION public.authorize_public_memorial_media(p_device_public_id uuid, p_media_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(bucket_name text, object_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    WITH published_memorial AS (
        SELECT
            m.id,
            m.profile_photo_path,
            s.show_featured_photo,
            s.show_photographs,
            s.show_videos,
            s.show_voice_recordings

        FROM public.devices d

        JOIN public.memorials m
            ON m.id = d.memorial_id

        JOIN public.memorial_public_settings s
            ON s.memorial_id = m.id

        WHERE d.public_id = p_device_public_id
          AND d.status = 'claimed'
          AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
          AND s.published_at IS NOT NULL
    )

    SELECT
        'memorial-media'::text,
        m.profile_photo_path

    FROM published_memorial m

    WHERE p_media_id IS NULL
      AND m.show_featured_photo = true
      AND m.profile_photo_path =
          m.id::text || '/featured.jpg'

    UNION ALL

    SELECT
        CASE g.media_type
            WHEN 'photo' THEN 'memorial-media'
            WHEN 'video' THEN 'memorial-videos'
            WHEN 'audio' THEN 'memorial-audio'
        END::text,

        g.object_path

    FROM published_memorial m

    JOIN public.memorial_gallery g
        ON g.memorial_id = m.id

    WHERE p_media_id IS NOT NULL
      AND g.id = p_media_id
      AND g.is_public = true

      AND split_part(g.object_path, '/', 1)
          = m.id::text

      AND (
          (
              g.media_type = 'photo'
              AND m.show_photographs = true
          )
          OR
          (
              g.media_type = 'video'
              AND m.show_videos = true
          )
          OR
          (
              g.media_type = 'audio'
              AND m.show_voice_recordings = true
          )
      );

$function$;

CREATE OR REPLACE FUNCTION public.submit_memorial_visitor_activity(p_device_public_id uuid, p_activity_type text, p_visitor_name text DEFAULT ''::text, p_message text DEFAULT ''::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_memorial_id uuid;
    v_allow_candles boolean;
    v_allow_memories boolean;
    v_name text;
    v_message text;
BEGIN

    IF p_activity_type IS NULL OR
       p_activity_type NOT IN ('candle', 'memory') THEN
        RAISE EXCEPTION 'Invalid activity type';
    END IF;

    v_name := trim(COALESCE(p_visitor_name, ''));
    v_message := trim(COALESCE(p_message, ''));

    IF char_length(v_name) > 100 OR
       char_length(v_message) > 2000 THEN
        RAISE EXCEPTION 'Submission is too long';
    END IF;

    SELECT
        m.id,
        s.allow_candles,
        s.allow_visitor_memories
    INTO
        v_memorial_id,
        v_allow_candles,
        v_allow_memories

    FROM public.devices d

    JOIN public.memorials m
        ON m.id = d.memorial_id

    JOIN public.memorial_public_settings s
        ON s.memorial_id = m.id

    WHERE d.public_id = p_device_public_id
      AND d.status = 'claimed'
      AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
      AND s.published_at IS NOT NULL

    FOR SHARE OF d, m, s;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Memorial unavailable';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended(
            v_memorial_id::text, 0
        )
    );

    IF p_activity_type = 'candle' THEN

        IF v_allow_candles IS NOT TRUE THEN
            RAISE EXCEPTION
                'Candle lighting is unavailable';
        END IF;

        IF (
            SELECT count(*)
            FROM public.memorial_candles
            WHERE memorial_id = v_memorial_id
              AND created_at >
                  now() - interval '1 hour'
        ) >= 60 THEN
            RAISE EXCEPTION
                'Please try again later';
        END IF;

        INSERT INTO public.memorial_candles (
            memorial_id,
            visitor_name
        )
        VALUES (
            v_memorial_id,
            v_name
        );

    ELSE

        IF v_allow_memories IS NOT TRUE THEN
            RAISE EXCEPTION
                'Memory submissions are unavailable';
        END IF;

        IF char_length(v_name) = 0 OR
           char_length(v_message) = 0 THEN
            RAISE EXCEPTION
                'Name and memory are required';
        END IF;

        IF (
            SELECT count(*)
            FROM public.memorial_visitor_memories
            WHERE memorial_id = v_memorial_id
              AND created_at >
                  now() - interval '1 hour'
        ) >= 20 THEN
            RAISE EXCEPTION
                'Please try again later';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM public.memorial_visitor_memories
            WHERE memorial_id = v_memorial_id
              AND lower(visitor_name) = lower(v_name)
              AND message = v_message
              AND created_at >
                  now() - interval '24 hours'
        ) THEN
            RAISE EXCEPTION
                'This memory has already been submitted';
        END IF;

        INSERT INTO public.memorial_visitor_memories (
            memorial_id,
            visitor_name,
            message,
            status
        )
        VALUES (
            v_memorial_id,
            v_name,
            v_message,
            'pending'
        );

    END IF;

    RETURN true;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_burial_location(p_device_public_id uuid)
 RETURNS TABLE(cemetery_name text, cemetery_address text, burial_plot text, burial_latitude numeric, burial_longitude numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT
        m.cemetery_name,
        m.cemetery_address,
        m.burial_plot,
        m.burial_latitude,
        m.burial_longitude
    FROM public.devices d
    JOIN public.memorials m
        ON m.id = d.memorial_id
    JOIN public.memorial_public_settings s
        ON s.memorial_id = m.id
    WHERE d.public_id = p_device_public_id
      AND d.status = 'claimed'
      AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
      AND s.published_at IS NOT NULL
      AND m.burial_location_public = true;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_memorial_activity(p_device_public_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT jsonb_build_object(

        'candle_count',
        CASE WHEN s.allow_candles THEN (
            SELECT count(*)
            FROM public.memorial_candles c
            WHERE c.memorial_id = m.id
        )
        ELSE 0 END,

        'memories',
        CASE WHEN s.allow_visitor_memories THEN (

            SELECT COALESCE(
                jsonb_agg(to_jsonb(v)
                    ORDER BY v.created_at DESC),
                '[]'::jsonb
            )
            FROM (
                SELECT
                    visitor_name,
                    visitor_relationship,
                    message,
                    created_at
                FROM public.memorial_visitor_memories
                WHERE memorial_id = m.id
                  AND status = 'approved'
                ORDER BY created_at DESC
                LIMIT 100
            ) v

        )
        ELSE '[]'::jsonb END

    )

    FROM public.devices d

    JOIN public.memorials m
        ON m.id = d.memorial_id

    JOIN public.memorial_public_settings s
        ON s.memorial_id = m.id

    WHERE d.public_id = p_device_public_id
      AND d.status = 'claimed'
      AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
      AND s.published_at IS NOT NULL;

$function$;

CREATE OR REPLACE FUNCTION public.authorize_public_memorial_cover(p_device_public_id uuid)
 RETURNS TABLE(bucket_name text, object_path text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT
        'memorial-media'::text,
        g.object_path::text

    FROM public.devices d

    JOIN public.memorials m
        ON m.id = d.memorial_id

    JOIN public.memorial_public_settings s
        ON s.memorial_id = m.id

    JOIN public.memorial_gallery g
        ON g.memorial_id = m.id
        AND g.object_path = s.cover_photo_path

    WHERE d.public_id = p_device_public_id
      AND d.status = 'claimed'
      AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
      AND s.published_at IS NOT NULL
      AND s.show_cover_photo = true
      AND g.mime_type IN (
          'image/jpeg',
          'image/png',
          'image/webp'
      )
      AND EXISTS (
          SELECT 1
          FROM storage.objects o
          WHERE o.bucket_id = 'memorial-media'
            AND o.name = g.object_path
      )

    LIMIT 1;

$function$;

CREATE OR REPLACE FUNCTION public.get_public_memorial_family_tree(p_device_public_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

SELECT jsonb_build_object(
    'members',
    COALESCE((
        SELECT jsonb_agg(
            jsonb_build_object(
                'id', f.id,
                'full_name', f.full_name,
                'is_memorial_subject',
                    f.is_memorial_subject
            )
            ORDER BY
                f.is_memorial_subject DESC,
                f.full_name
        )
        FROM public.memorial_family_members f
        WHERE f.memorial_id = m.id
          AND f.is_public = true
    ), '[]'::jsonb),

    'relationships',
    COALESCE((
        SELECT jsonb_agg(
            jsonb_build_object(
                'member_id', r.member_id,
                'related_member_id',
                    r.related_member_id,
                'relationship_type',
                    r.relationship_type
            )
        )
        FROM public.memorial_family_relationships r
        JOIN public.memorial_family_members a
            ON a.id = r.member_id
           AND a.memorial_id = m.id
        JOIN public.memorial_family_members b
            ON b.id = r.related_member_id
           AND b.memorial_id = m.id
        WHERE r.memorial_id = m.id
          AND a.is_public = true
          AND b.is_public = true
    ), '[]'::jsonb)
)
FROM public.devices d
JOIN public.memorials m
    ON m.id = d.memorial_id
JOIN public.memorial_public_settings s
    ON s.memorial_id = m.id
WHERE d.public_id = p_device_public_id
  AND d.status = 'claimed'
  AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
  AND s.published_at IS NOT NULL
  AND s.show_family_tree = true;

$function$;

CREATE OR REPLACE FUNCTION public.get_public_portrait_position(p_device_public_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT jsonb_build_object(
        'portrait_x', m.portrait_x,
        'portrait_y', m.portrait_y,
        'portrait_zoom', m.portrait_zoom
    )
    FROM public.devices d
    JOIN public.memorials m
        ON m.id = d.memorial_id
    JOIN public.memorial_public_settings s
        ON s.memorial_id = m.id
    WHERE d.public_id = p_device_public_id
      AND d.status = 'claimed'
      AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
      AND s.published_at IS NOT NULL
      AND s.show_featured_photo = true;

$function$;

CREATE OR REPLACE FUNCTION public.get_public_memorial_connections(p_device_public_id uuid)
 RETURNS TABLE(related_device_public_id uuid, relationship text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT DISTINCT
        rd.public_id,
        c.relationship
    FROM public.devices d
    JOIN public.memorials m
        ON m.id = d.memorial_id
    JOIN public.memorial_public_settings s
        ON s.memorial_id = m.id
    JOIN public.memorial_connections c
        ON c.memorial_id = m.id
    JOIN public.memorials r
        ON r.id = c.related_memorial_id
    JOIN public.devices rd
        ON rd.memorial_id = r.id
    JOIN public.memorial_public_settings rs
        ON rs.memorial_id = r.id
    WHERE d.public_id = p_device_public_id
      AND d.status = 'claimed'
      AND rd.status = 'claimed'
      AND m.is_published = true AND NOT btd_commerce_test.v91_suspended(m.id)
      AND r.is_published = true AND NOT btd_commerce_test.v91_suspended(r.id)
      AND s.published_at IS NOT NULL
      AND rs.published_at IS NOT NULL
      AND c.is_public = true
      AND m.owner_id = r.owner_id;
$function$;

alter table btd_commerce_test.v90_previews drop constraint v90_previews_milestone_check,
 add constraint v90_previews_milestone_check check(milestone in ('early','week','today','late14','late30','late90','suspended','receipt','waived'));
CREATE OR REPLACE FUNCTION btd_commerce_test.v90_window(days_left integer)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE STRICT
 SET search_path TO ''
AS $function$
 select case when days_left>30 then null when days_left>7 then 'early' when days_left>0 then 'week'
 when days_left=0 then 'today' when days_left> -14 then null when days_left> -30 then 'late14'
 when days_left> -90 then 'late30' when days_left=-90 then 'late90' else 'suspended' end
$function$;

CREATE OR REPLACE FUNCTION btd_commerce_test.v90_queue(t date, target uuid DEFAULT NULL::uuid, receipt text DEFAULT NULL::text, prior date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare n int;
begin
 perform btd_commerce_test.v90_guard();
 with eligible as (
  select b.*,coalesce(receipt,case when b.extended_until=t then 'late90' else btd_commerce_test.v90_window(b.due_on-t) end) stage
  from btd_commerce_test.v90_book b
  where (target is null or b.id=target) and (receipt is not null or (b.due_on<=t+30 and (b.extended_until is null or b.extended_until<=t)))
 ), drafts as (
  select e.*,v.channel,case
    when stage='suspended' then 'Your Beyond the Dates memorial has been temporarily suspended. Your memories are safe. Public viewing and uploads will resume after renewal, subject to your sharing settings. To reactivate, sign in or email beyondthedates.life@gmail.com. Never email card details.'
    when stage='receipt' then 'Renewal recorded in staging. Your next renewal is '||e.due_on||'.'
    when stage='waived' then 'This year is covered by a waiver. Your next renewal is '||e.due_on||'.'
    else 'Your annual preservation of $'||to_char(e.annual_cents::numeric/100,'FM999999990.00')||
      case when e.due_on=t then ' is due today.' when e.due_on>t then ' is due on '||e.due_on||'.'
      else ' was due on '||e.due_on||'. Your memories are still available.' end ||
      case when stage='late90' then ' Today is your last day of grace. Public viewing and new uploads pause tomorrow unless you renew. For help, email beyondthedates.life@gmail.com.' when e.due_on<=t then ' Public viewing and new uploads pause after '||greatest(e.due_on+90,e.extended_until)||' unless you renew.' else '' end end msg
  from eligible e cross join lateral (values('dashboard',true),('email',e.email_preview),('push',e.push_preview)) v(channel,allowed)
  where e.stage is not null and v.allowed
 )
 insert into btd_commerce_test.v90_previews(cycle_id,due_on,milestone,channel,body)
 select id,coalesce(prior,due_on),stage,channel,'Preview only · '||msg||' Visit your Family Dashboard for details. No charge was made.'
 from drafts on conflict do nothing;
 get diagnostics n=row_count;
 return n;
end $function$;

-- Support queue holds only owner-verified intent. No message body, payment data or automatic billing authority.
create table btd_commerce_test.v91_requests (
 id uuid primary key default gen_random_uuid(),
 cycle_id uuid not null references btd_commerce_test.v90_cycles(id) on delete cascade,
 due_on date not null, requester uuid not null, route text not null check(route in ('email','phone')),
 autopay_info boolean not null, requested_at timestamptz not null default clock_timestamp(),
 unique(cycle_id,due_on,requester));
alter table btd_commerce_test.v91_requests enable row level security;
revoke all on table btd_commerce_test.v91_requests from public,anon,authenticated,service_role;
alter table btd_commerce_test.v90_history drop constraint v90_history_kind_check,
 add constraint v90_history_kind_check check(kind in ('cash','check','renew','waive','extend','hosted_test','phone_test'));
CREATE OR REPLACE FUNCTION btd_commerce_test.v90_api(action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 a uuid:=auth.uid(); t date:=btd_commerce_test.v90_today(); x btd_commerce_test.v90_book%rowtype;
 h btd_commerce_test.v90_history%rowtype; cid uuid; rid uuid; req uuid; expected date; amount int; ext date; nd date;
begin
 if a is null or not exists(select from auth.users u where u.id=a and u.email_confirmed_at is not null
 and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()))
 then raise exception 'Verified sign-in required' using errcode='42501';end if;
 perform btd_commerce_test.v90_guard();
 if action='request_support' then
  if p is null or jsonb_typeof(p)<>'object' or p-array['cycle_id','expected_due_on','route','autopay_info']<>'{}'::jsonb
   or coalesce(p->>'route','') not in ('email','phone') or jsonb_typeof(p->'autopay_info') is distinct from 'boolean'
   then raise exception 'Choose a contact method';end if;
  cid:=(p->>'cycle_id')::uuid;
  perform 1 from btd_commerce_test.v90_cycles c join public.memorials m on m.id=c.memorial_id
   where c.id=cid and m.owner_id=a and c.due_on=(p->>'expected_due_on')::date and c.due_on<=t+30 for update of c,m;
  if not found then raise exception 'Active owner and matching renewal required' using errcode='42501';end if;
  insert into btd_commerce_test.v91_requests(cycle_id,due_on,requester,route,autopay_info)
   values(cid,(p->>'expected_due_on')::date,a,p->>'route',(p->>'autopay_info')::boolean)
   on conflict(cycle_id,due_on,requester) do update set route=excluded.route,autopay_info=excluded.autopay_info;
  action:='mine';
 end if;
 if action='scan' then
  return jsonb_build_object('notice',exists(select from public.devices d join btd_commerce_test.v90_book b on b.memorial_id=d.memorial_id
    where d.public_id=(p->>'device')::uuid and d.status='claimed' and b.owner_id=a and b.due_on<=t+30));
 elsif action in ('mine','preferences') then
  if action='preferences' then
   if jsonb_typeof(p->'email') is distinct from 'boolean' or jsonb_typeof(p->'push') is distinct from 'boolean' then raise exception 'Choose both preferences';end if;
   update btd_commerce_test.v90_cycles c set preference_owner=a,email_preview=(p->>'email')::boolean,push_preview=(p->>'push')::boolean
    from public.memorials m where c.id=(p->>'cycle_id')::uuid and c.memorial_id=m.id and m.owner_id=a;
   if not found then raise exception 'Owner access required' using errcode='42501';end if;
  end if;
  return jsonb_build_object('mode','simulation_only','today',t,'accounts',coalesce((
    select jsonb_agg(jsonb_build_object('id',b.id,'name',m.full_name,'devices',b.devices,'plan_code',b.plan_code,
    'annual_cents',b.annual_cents,'due_on',b.due_on,'days_left',b.due_on-t,'grace_until',greatest(b.due_on+90,b.extended_until),
    'request',(select jsonb_build_object('id',rq.id,'route',rq.route,'autopay_info',rq.autopay_info,'requested_at',rq.requested_at)
     from btd_commerce_test.v91_requests rq where rq.cycle_id=b.id and rq.due_on=b.due_on and rq.requester=b.owner_id),
    'state',btd_commerce_test.v90_status(b.due_on,b.extended_until,t),'email',coalesce(b.email_preview,false),'push',coalesce(b.push_preview,false),
    'history',coalesce((select jsonb_agg(jsonb_build_object('date',e.created_at,'kind',e.kind,'amount_cents',e.amount_cents,'next_due',e.next_due)
      order by e.created_at desc) from btd_commerce_test.v90_history e where e.cycle_id=b.id),'[]'::jsonb)) order by b.due_on,b.id)
    from btd_commerce_test.v90_book b join public.memorials m on m.id=b.memorial_id where m.owner_id=a),'[]'::jsonb));
 end if;
 if not btd_commerce_test.management_allowed('preservation') then raise exception 'Preservation access required' using errcode='42501';end if;
 if action='snapshot' then
  return jsonb_build_object('mode','simulation_only','today',t,'actual_charge_cents',0,
   'monitor',(select to_jsonb(j)||jsonb_build_object('stale',j.last_success is null or j.last_success<now()-interval '26 hours',
    'scheduled',exists(select from cron.job where jobname='btd-v90-preservation-preview' and active)) from btd_commerce_test.v90_monitor j),
   'accounts',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'label',b.label,'kind',case when b.memorial_id is null then 'Training' else 'Family' end,
    'devices',b.devices,'plan_code',b.plan_code,'annual_cents',b.annual_cents,'due_on',b.due_on,'started_on',b.started_on,
    'extended_until',b.extended_until,'days_left',b.due_on-t,'grace_until',greatest(b.due_on+90,b.extended_until),
    'request',(select jsonb_build_object('id',rq.id,'route',rq.route,'autopay_info',rq.autopay_info,'requested_at',rq.requested_at)
     from btd_commerce_test.v91_requests rq where rq.cycle_id=b.id and rq.due_on=b.due_on and rq.requester=b.owner_id),
    'state',btd_commerce_test.v90_status(b.due_on,b.extended_until,t)) order by b.due_on,b.id) from btd_commerce_test.v90_book b),'[]'::jsonb),
   'history',coalesce((select jsonb_agg(to_jsonb(e)-'actor'-'id' order by e.created_at desc) from btd_commerce_test.v90_history e),'[]'::jsonb),
   'previews',coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from
      (select * from btd_commerce_test.v90_previews order by created_at desc limit 250)n),'[]'::jsonb));
 end if;
 if action='run' and p->'acknowledged'='true'::jsonb then
  if btd_commerce_test.v90_tick()<0 then raise exception 'Preview run failed. Check the scheduler.';end if;
  return jsonb_build_object('mode','simulation_only');
 end if;
 if action is null or action not in ('cash','check','waive','extend','hosted_test','phone_test') or p->'acknowledged' is distinct from 'true'::jsonb
 or (p-array['id','cycle_id','expected_due_on','expected_cents','until','acknowledged'])<>'{}'::jsonb then raise exception 'Confirm a supported staging action';end if;
 cid:=(p->>'cycle_id')::uuid; req:=(p->>'id')::uuid;expected:=(p->>'expected_due_on')::date;amount:=(p->>'expected_cents')::int;
 ext:=(p->>'until')::date;
 if cid is null or req is null or expected is null or amount is null or (ext is not null)<>(action='extend') then raise exception 'Incomplete request';end if;
 perform pg_advisory_xact_lock(hashtextextended(req::text,90));
 select * into h from btd_commerce_test.v90_history where id=req;
 if found then
  if h.actor<>a or h.cycle_id<>cid or h.kind<>action or h.prior_due<>expected or h.grace_until is distinct from ext or h.amount_cents<>amount
   then raise exception 'Request already used';end if;
  return jsonb_build_object('duplicate',true,'actual_charge_cents',0);
 end if;
 select renewal_id into rid from btd_commerce_test.v90_cycles where id=cid;
 if rid is not null then perform 1 from btd_commerce_test.renewals where id=rid for update;end if;
 perform 1 from btd_commerce_test.v90_cycles where id=cid for update;
 select * into x from btd_commerce_test.v90_book where id=cid;
 if not found or x.due_on<>expected or x.annual_cents is distinct from amount then raise exception 'Schedule changed. Refresh and review.';end if;
 if action in ('hosted_test','phone_test') and not exists(select from btd_commerce_test.v91_requests r
  where r.cycle_id=cid and r.due_on=expected and r.requester=x.owner_id
    and r.route=case when action='phone_test' then 'phone' else 'email' end)
  then raise exception 'A matching verified support request is required';end if;
 if action='extend' then
  if ext<=greatest(t,x.due_on+90,x.extended_until) or ext>greatest(t,x.due_on)+366 then raise exception 'Choose a later grace date within one year';end if;
  nd:=x.due_on;
 else
  nd:=(x.due_on+interval '1 year')::date;
  if nd<=t then nd:=(t+interval '1 year')::date;end if;
  if rid is not null then
   insert into btd_commerce_test.preservation_accounts(renewal_id,plan_code,due_on,annual_cents)
   values(rid,x.plan_code,nd,x.annual_cents) on conflict(renewal_id) do update set due_on=excluded.due_on,updated_at=now();
  end if;
 end if;
 update btd_commerce_test.v90_cycles set due_on=nd,extended_until=ext where id=cid;
 insert into btd_commerce_test.v90_history(id,cycle_id,actor,kind,prior_due,next_due,grace_until,amount_cents)
 values(req,cid,a,action,x.due_on,nd,ext,x.annual_cents);
 if action<>'extend' then
  perform btd_commerce_test.v90_queue(t,cid,case when action='waive' then 'waived' else 'receipt' end,x.due_on);
 end if;
 return jsonb_build_object('duplicate',false,'next_due',nd,'actual_charge_cents',0);
end $function$;
