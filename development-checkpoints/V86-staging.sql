begin;
-- Beyond the Dates. Existing staging project only. Run as one transaction.
do $$ begin
 if not exists(select 1 from btd_commerce_test.payment_integration_gate where singleton and environment='staging' and provider is null and not live_enabled and not sandbox_enabled) then raise exception 'Locked training environment required';end if;
end $$;
create table btd_commerce_test.rehearsal_links(
 id uuid primary key references btd_commerce_test.inventory(id),
 renewal_id uuid not null references btd_commerce_test.renewals(id),
 claimed_at timestamptz
);
create index rehearsal_schedule_idx on btd_commerce_test.rehearsal_links(renewal_id);
create table btd_commerce_test.replacement_fulfillments(
 id uuid primary key references btd_commerce_test.support_cases(id),
 original_id uuid not null unique references btd_commerce_test.inventory(id),
 stock_id uuid not null unique references btd_commerce_test.inventory(id),
 allocated_at timestamptz not null default now(), packed_at timestamptz,
 carrier text check(carrier in ('usps','ups','fedex','pickup','other')),
 tracking text unique check(tracking ~ '^TEST-[A-Z0-9-]{4,40}$'),
 shipped_at timestamptz,delivered_at timestamptz,
 check((tracking is null and carrier is null and shipped_at is null and delivered_at is null)
    or (tracking is not null and carrier is not null and packed_at is not null and shipped_at is not null))
);
alter table btd_commerce_test.rehearsal_links enable row level security;
alter table btd_commerce_test.replacement_fulfillments enable row level security;
revoke all on btd_commerce_test.rehearsal_links,btd_commerce_test.replacement_fulfillments from public,anon,authenticated;
create trigger audit_links after insert or update on btd_commerce_test.rehearsal_links for each row execute function btd_commerce_test.capture_management_audit();
create trigger audit_replacements after insert or update on btd_commerce_test.replacement_fulfillments for each row execute function btd_commerce_test.capture_management_audit();
CREATE OR REPLACE FUNCTION btd_commerce_test.console(action text, p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
<<work>>
declare shared boolean; root_id uuid; schedule uuid; actor uuid:=auth.uid(); o btd_commerce_test.orders%rowtype; l record; v jsonb; x jsonb; n integer; s integer:=0; a integer:=0; totalqty integer:=0; sku text; plan text; qty integer; r uuid; orderid uuid; expected integer; channel text; outcome text; newid uuid; draft_kind text; device btd_commerce_test.inventory%rowtype; expected_url text; passed boolean; next_state text; phase text; profile text; carrier text; tracking text; serials jsonb; matched integer;
begin
 if not btd_commerce_test.management_allowed('owner_security') or not exists(select 1 from btd_commerce_test.staff st where st.user_id=actor) then raise exception 'Staff access required' using errcode='42501'; end if;
 if p is null or jsonb_typeof(p)<>'object' then raise exception 'Invalid request'; end if;
 if action='snapshot' then
  return jsonb_build_object('staff',true,'mode','simulation_only',
   'products',(select coalesce(jsonb_agg(to_jsonb(t) order by t.sku),'[]'::jsonb) from btd_commerce_test.products t),
   'plans',(select coalesce(jsonb_agg(to_jsonb(t) order by t.upgrade_cents),'[]'::jsonb) from btd_commerce_test.plans t),
   'metrics',(select jsonb_build_object('orders',count(*),'approved',count(*) filter(where t.outcome='approved'),'simulated_sales_cents',coalesce(sum(t.subtotal_cents) filter(where t.outcome='approved'),0),'actual_charge_cents',0,'awaiting_assignment',count(*) filter(where t.status='awaiting_assignment'),'owner_unread',count(*) filter(where t.owner_notified_at is not null and t.owner_read_at is null)) from btd_commerce_test.orders t),
   'stock',(select coalesce(jsonb_agg(to_jsonb(t) order by t.sku),'[]'::jsonb) from (select pr.sku,pr.label,count(i.id) filter(where i.line_id is null and i.qa_state='ready' and not exists(select 1 from btd_commerce_test.replacement_fulfillments rf where rf.stock_id=i.id)) available,count(i.id) filter(where i.line_id is not null or exists(select 1 from btd_commerce_test.replacement_fulfillments rf where rf.stock_id=i.id)) assigned,count(i.id) filter(where i.line_id is null and i.qa_state<>'ready') pending_qa,count(i.id) filter(where i.line_id is null and i.qa_state='quarantined') quarantined from btd_commerce_test.products pr left join btd_commerce_test.inventory i on i.sku=pr.sku group by pr.sku,pr.label)t),
   'orders',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb) from (select ord.id,coalesce((ord.request_payload->>'shared')::boolean,false) shared, 'TEST-'||ord.id::text as order_number,ord.created_at,ord.channel,ord.outcome,ord.status,ord.subtotal_cents,ord.annual_cents,ord.actual_charge_cents,ord.customer_profile,ord.packed_at,ord.carrier,ord.tracking_reference,ord.shipped_at,ord.delivered_at,ord.owner_notified_at,ord.owner_read_at,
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
  if (p - array['request_id','channel','outcome','acknowledged','lines','customer_profile','shared']) <> '{}'::jsonb then raise exception 'Unexpected test order fields';end if;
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
  insert into btd_commerce_test.orders(request_id,created_by,request_payload,channel,outcome,status,subtotal_cents,annual_cents,customer_profile,owner_notified_at)
  values(r,actor,p,work.channel,work.outcome,case when work.outcome='approved' then 'awaiting_assignment' else work.outcome end,s,a,profile,case when work.outcome='approved' then now() else null end) returning id into orderid;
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
CREATE OR REPLACE FUNCTION btd_commerce_test.support_console(action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f btd_commerce_test.replacement_fulfillments%rowtype; unit_id uuid; a uuid:=auth.uid(); r uuid; oid uuid; inv uuid; cat text; issue_text text; sid uuid; next_state text; note text; tracking text; old btd_commerce_test.support_cases%rowtype; ev btd_commerce_test.support_case_events%rowtype; order_state text;
begin
 if not btd_commerce_test.management_allowed('support') then raise exception 'Customer support access required' using errcode='42501';end if;
 if action='snapshot' then return jsonb_build_object('mode','simulation_only','profiles',jsonb_build_array(jsonb_build_object('id','jordan','label','Jordan (fictional online customer)'),jsonb_build_object('id','partner','label','Partner (fictional cash customer)')),
 'orders',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') from (select o.id,o.customer_profile,o.created_at,o.channel,o.status,o.outcome,o.subtotal_cents,o.delivered_at,
 (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'serial',i.serial,'sku',i.sku) order by i.serial),'[]') from btd_commerce_test.inventory i join btd_commerce_test.lines l on i.line_id=l.id where l.order_id=o.id) units,
 (select coalesce(jsonb_agg(jsonb_build_object('sku',l.sku,'plan',l.plan,'qty',l.qty)),'[]') from btd_commerce_test.lines l where l.order_id=o.id) lines from btd_commerce_test.orders o)x),
 'cases',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') from (select c.id,c.order_id,c.inventory_id,
 (select jsonb_build_object('serial',i.serial,'packed_at',rf.packed_at,'shipped_at',rf.shipped_at,'delivered_at',rf.delivered_at,'carrier',rf.carrier,'tracking',rf.tracking)
 from btd_commerce_test.replacement_fulfillments rf join btd_commerce_test.inventory i on i.id=rf.stock_id where rf.id=c.id) fulfillment,c.category,c.issue,c.state,c.resolution,c.tracking_reference,c.created_at,c.updated_at,
 (select coalesce(jsonb_agg(jsonb_build_object('state',e.state,'resolution',e.resolution,'created_at',e.created_at,'tracking_reference',e.tracking_reference) order by e.created_at),'[]') from btd_commerce_test.support_case_events e where e.case_id=c.id) history
 from btd_commerce_test.support_cases c)x));
 elsif action='open_case' then
 if p->'acknowledged' is distinct from 'true'::jsonb then raise exception 'Confirm fictional case';end if;
 r:=(p->>'id')::uuid;oid:=(p->>'order_id')::uuid;inv:=nullif(p->>'inventory_id','')::uuid;cat:=p->>'category';issue_text:=btrim(p->>'issue');
 if r is null or oid is null or cat is null or cat not in ('question','order_support','warranty','replacement') or issue_text is null or length(issue_text) not between 1 and 500 then raise exception 'Invalid case';end if;
 perform pg_advisory_xact_lock(hashtextextended(r::text,80));
 select * into old from btd_commerce_test.support_cases where id=r;
 if found then if old.created_by<>a or old.order_id<>oid or old.inventory_id is distinct from inv or old.category<>cat or old.issue<>issue_text then raise exception 'Request reused';end if;return jsonb_build_object('duplicate',true,'id',r);end if;
 select o.status into order_state from btd_commerce_test.orders o where o.id=oid;if not found then raise exception 'Fictional order required';end if;
 if cat in ('warranty','replacement') and (inv is null or order_state<>'delivered') then raise exception 'Warranty/replacement requires a delivered fictional unit';end if;
 if inv is not null and not exists(select 1 from btd_commerce_test.inventory i join btd_commerce_test.lines l on l.id=i.line_id where i.id=inv and l.order_id=oid) then raise exception 'Unit does not belong to order';end if;
 insert into btd_commerce_test.support_cases(id,order_id,inventory_id,category,issue,created_by) values(r,oid,inv,cat,issue_text,a);
 insert into btd_commerce_test.support_case_events(id,case_id,actor,state) values(r,r,a,'open');return jsonb_build_object('id',r,'duplicate',false);
 elsif action in ('allocate','pack_replacement','ship_replacement') then
  if p->'acknowledged' is distinct from 'true'::jsonb then raise exception 'Confirm mock fulfillment';end if;
  sid:=(p->>'case_id')::uuid;
  select * into old from btd_commerce_test.support_cases where id=sid and category='replacement' and state='approved' for update;
  if not found then raise exception 'Approved replacement required';end if;
  select * into f from btd_commerce_test.replacement_fulfillments where id=sid for update;
  if action='allocate' then
   if found then return jsonb_build_object('duplicate',true);end if;
   perform 1 from btd_commerce_test.inventory where id=old.inventory_id for update;
   if exists(select 1 from btd_commerce_test.replacement_fulfillments where original_id=old.inventory_id) then raise exception 'This unit already has a replacement';end if;
   select i.id into unit_id from btd_commerce_test.inventory i join btd_commerce_test.inventory orig on orig.id=old.inventory_id and orig.sku=i.sku
    where i.line_id is null and i.qa_state='ready' and not exists(select 1 from btd_commerce_test.replacement_fulfillments rf where rf.stock_id=i.id)
    order by i.serial limit 1 for update of i skip locked;
   if not found then raise exception 'No matching QA-ready test stock. Complete both inspections in Operations.';end if;
   insert into btd_commerce_test.replacement_fulfillments(id,original_id,stock_id) values(sid,old.inventory_id,unit_id);
  elsif not found then raise exception 'Allocate stock first';
  elsif action='pack_replacement' then
   if not exists(select 1 from btd_commerce_test.inventory i where i.id=f.stock_id and i.serial=p->>'serial' and i.qa_state='ready') then raise exception 'Check the replacement package serial';end if;
   if f.packed_at is not null then return jsonb_build_object('duplicate',true);end if;
   update btd_commerce_test.replacement_fulfillments set packed_at=now() where id=sid;
  else
   if f.packed_at is null or (p->>'carrier') is null or (p->>'carrier') not in ('usps','ups','fedex','pickup','other') or coalesce(p->>'tracking','') !~ '^TEST-[A-Z0-9-]{4,40}$' then raise exception 'Verify packing, carrier and TEST tracking';end if;
   if f.shipped_at is not null then
    if f.tracking=p->>'tracking' and f.carrier=p->>'carrier' then return jsonb_build_object('duplicate',true);end if;
    raise exception 'Shipment already recorded';
   end if;
   update btd_commerce_test.replacement_fulfillments set carrier=p->>'carrier',tracking=p->>'tracking',shipped_at=now() where id=sid;
  end if;
  insert into btd_commerce_test.events(actor,order_id,action) values(a,old.order_id,action);
  return jsonb_build_object('simulation_only',true,'actual_charge_cents',0);
 elsif action='transition' then
 r:=(p->>'id')::uuid;sid:=(p->>'case_id')::uuid;next_state:=p->>'state';note:=btrim(p->>'resolution');tracking:=nullif(btrim(p->>'tracking_reference'),'');
 if r is null or sid is null or next_state is null or note is null or length(note) not between 1 and 500 or p->'acknowledged' is distinct from 'true'::jsonb then raise exception 'Confirm case update with resolution note';end if;
 perform pg_advisory_xact_lock(hashtextextended(r::text,80));
 select * into ev from btd_commerce_test.support_case_events where id=r;
 if found then if ev.case_id<>sid or ev.actor<>a or ev.state<>next_state or ev.resolution is distinct from note or ev.tracking_reference is distinct from tracking then raise exception 'Request reused';end if;return jsonb_build_object('duplicate',true,'id',sid);end if;
 select * into old from btd_commerce_test.support_cases where id=sid for update;if not found then raise exception 'Case not found';end if;
 if not ((old.state='open' and next_state='in_review') or (old.state='in_review' and next_state='resolved' and old.category in ('question','order_support')) or (old.state='in_review' and next_state in ('approved','declined') and old.category in ('warranty','replacement')) or (old.state='approved' and next_state='resolved')) then raise exception 'Invalid case transition';end if;
 if old.category='replacement' and next_state='resolved' and (tracking is null or tracking !~ '^TEST-[A-Z0-9-]{4,40}$') then raise exception 'Mock replacement dispatch requires TEST tracking';end if;
 if tracking is not null and (old.category<>'replacement' or next_state<>'resolved') then raise exception 'Tracking only for approved replacement completion';end if;
 if old.category='replacement' and next_state='resolved' then
  if p->'delivered' is distinct from 'true'::jsonb then raise exception 'Confirm mock delivery';end if;
  update btd_commerce_test.replacement_fulfillments rf set delivered_at=now() where rf.id=sid and rf.shipped_at is not null and rf.tracking=btrim(p->>'tracking_reference');
  if not found then raise exception 'Record a matching mock shipment first';end if;
 end if;
 update btd_commerce_test.support_cases set state=next_state,resolution=note,tracking_reference=tracking,updated_at=now() where id=sid;
 insert into btd_commerce_test.support_case_events(id,case_id,actor,state,resolution,tracking_reference) values(r,sid,a,next_state,note,tracking);
 return jsonb_build_object('id',sid,'duplicate',false);
 else raise exception 'Unknown support action';end if;
end $function$;
CREATE OR REPLACE FUNCTION btd_commerce_test.security_console(action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid; perm text; enabled boolean; result jsonb; t text;
begin
 if not btd_commerce_test.management_allowed('owner_security') then raise exception 'Owner access required' using errcode='42501';end if;
 if action='snapshot' then return jsonb_build_object('mode','simulation_only','owner_count',(select count(*) from btd_commerce_test.staff),
 'permissions',(select coalesce(jsonb_agg(to_jsonb(g) order by g.updated_at desc),'[]') from btd_commerce_test.management_permissions g),
 'audit',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]') from (select id,actor,table_name,operation,record_key,created_at from btd_commerce_test.management_audit order by id desc limit 250)x),
 'legacy_events',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc),'[]') from (select e.id,e.actor,e.action,e.order_id,e.created_at from btd_commerce_test.events e order by e.id desc limit 100)x),
 'checks',jsonb_build_object('all_commerce_rls',not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='btd_commerce_test' and c.relkind='r' and not c.relrowsecurity),
 'no_client_table_grants',not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='btd_commerce_test' and c.relkind='r' and (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))),
 'real_charges_zero',not exists(select 1 from btd_commerce_test.orders where coalesce(actual_charge_cents,0)<>0),
 'outbox_preview_only',not exists(select 1 from btd_commerce_test.outbox where state<>'preview_only')));
 elsif action='permission' then
 if p->'acknowledged' is distinct from 'true'::jsonb or jsonb_typeof(p->'active') is distinct from 'boolean' then raise exception 'Confirm permission change';end if;
 target:=(p->>'user_id')::uuid;perm:=p->>'scope';enabled:=(p->>'active')::boolean;
 if target is null or target=auth.uid() or perm is null or perm not in ('finance','support','preservation') or exists(select 1 from btd_commerce_test.staff where user_id=target) then raise exception 'Cannot change legacy owner permissions';end if;
 if not exists(select 1 from auth.users u where u.id=target and (not enabled or (u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now())))) then raise exception 'Existing verified staging account required';end if;
 insert into btd_commerce_test.management_permissions(user_id,scope,active,changed_by) values(target,perm,enabled,auth.uid()) on conflict(user_id,scope) do update set active=excluded.active,changed_by=excluded.changed_by,updated_at=now() where management_permissions.active is distinct from excluded.active;
 return jsonb_build_object('mode','simulation_only','scope',perm,'active',enabled);
 elsif action='backup' then
 -- Bounded to fictional commerce records. No auth, vault, family data, or storage object content.
 result:=jsonb_build_object('mode','simulation_only','format','btd-commerce-recovery-v82','staging_project','onamwjlwahkppkdjfxtt','exported_at',now(),'limits','Fictional commerce export only; does not replace managed database and object backups.');
 foreach t in array array['products','plans','orders','lines','inventory','renewals','outbox','events','finance_entries','support_cases','support_case_events','preservation_accounts','preservation_events','management_permissions','management_audit','rehearsal_links','replacement_fulfillments'] loop
 execute format('select coalesce(jsonb_agg(to_jsonb(x)),''[]''::jsonb) from btd_commerce_test.%I x',t) into p;
 result:=result||jsonb_build_object(t,p);
 end loop;return result;
 else raise exception 'Unknown security action';end if;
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
 'Illustrative order subtotal: $' || to_char(o.subtotal_cents::numeric/100,'FM999999990.00') || E'\n' ||
 'Actual charge: $0.00' || E'\n' ||
 'Illustrative annual preservation after first 12 months: $' || to_char(o.annual_cents::numeric/100,'FM999999990.00') || E'\n' ||
 case when p_kind='renewal_reminder' then 'Example renewal date: '||coalesce((select min(coalesce(pa.due_on,rn.due_on))::text from btd_commerce_test.renewals rn left join btd_commerce_test.preservation_accounts pa on pa.renewal_id=rn.id join btd_commerce_test.inventory i on i.id=rn.inventory_id join btd_commerce_test.lines ln on ln.id=i.line_id where ln.order_id=o.id),'not assigned')||E'\n' else '' end ||
 case when o.customer_profile='jordan' then 'Fictional recipient: Jordan Example, 123 Example Lane, Sample City, MS 00000' || E'\n' when o.customer_profile='partner' then 'Fictional recipient: Casey Example, 456 Training Road, Sample City, MS 00000' || E'\n' else '' end ||
 case when p_kind in ('shipped','delivered') and o.tracking_reference is not null then 'Mock carrier: '||upper(o.carrier)||' · Reference: '||o.tracking_reference||E'\n' else '' end ||
 E'\nNo real order, billing agreement, shipment, subscription, activation code, or customer email exists.\nBeyond the Dates — staging.'
from btd_commerce_test.orders o where o.id=p_order_id;
$function$;
CREATE OR REPLACE FUNCTION btd_commerce_test.preservation_console(action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a uuid:=auth.uid(); rid uuid; req uuid; acct btd_commerce_test.preservation_accounts%rowtype; previous btd_commerce_test.preservation_events%rowtype; current_plan btd_commerce_test.plans%rowtype; target btd_commerce_test.plans%rowtype; amount integer:=0; expected date; window_code text; delta_days integer; continuity_value text; today date:=(now() at time zone 'America/Chicago')::date;
begin
 if not btd_commerce_test.management_allowed('preservation') then raise exception 'Preservation access required' using errcode='42501';end if;
 if action='snapshot' then return jsonb_build_object('mode','simulation_only','today',today,
 'plans',(select jsonb_agg(to_jsonb(pl) order by pl.upgrade_cents) from btd_commerce_test.plans pl),
 'accounts',(select coalesce(jsonb_agg(to_jsonb(x) order by x.due_on),'[]') from (select r.id renewal_id,i.serial,
 (select jsonb_agg(i2.serial order by i2.serial) from btd_commerce_test.rehearsal_links rl join btd_commerce_test.inventory i2 on i2.id=rl.id where rl.renewal_id=r.id) linked_serials,
 (select jsonb_agg(i3.serial order by i3.serial) from btd_commerce_test.replacement_fulfillments rf join btd_commerce_test.inventory i3 on i3.id=rf.stock_id left join btd_commerce_test.rehearsal_links rl on rl.id=rf.original_id where rf.delivered_at is not null and (rl.renewal_id=r.id or rf.original_id=r.inventory_id)) replacement_serials,l.order_id,o.customer_profile,coalesce(pa.plan_code,l.plan) plan_code,coalesce(pa.due_on,r.due_on) due_on,coalesce(pa.annual_cents,r.annual_cents) annual_cents,coalesce(pa.continuity,'review_needed') continuity,
 case when coalesce(pa.due_on,r.due_on)<today then 'overdue_preserved' when coalesce(pa.due_on,r.due_on)<=today+30 then 'due_soon' else 'current' end state
 from btd_commerce_test.renewals r join btd_commerce_test.inventory i on i.id=r.inventory_id join btd_commerce_test.lines l on l.id=i.line_id join btd_commerce_test.orders o on o.id=l.order_id left join btd_commerce_test.preservation_accounts pa on pa.renewal_id=r.id)x),
 'events',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') from (select id,renewal_id,kind,prior_due_on,amount_cents,actual_charge_cents,request_payload,created_at from btd_commerce_test.preservation_events)x));
 elsif action in ('renew','upgrade','reminder','continuity') then
 req:=(p->>'id')::uuid;rid:=(p->>'renewal_id')::uuid;expected:=(p->>'expected_due_on')::date;
 if req is null or rid is null or expected is null or p->'acknowledged' is distinct from 'true'::jsonb then raise exception 'Confirm fictional preservation action';end if;
 perform pg_advisory_xact_lock(hashtextextended(req::text,81));
 select * into previous from btd_commerce_test.preservation_events where id=req;
 if found then if previous.actor<>a or previous.kind<>action or previous.request_payload<>p then raise exception 'Request reused';end if;return jsonb_build_object('id',req,'duplicate',true,'actual_charge_cents',0);end if;
 -- Lock the original test schedule; never modify its dates or actual memorials.
 perform 1 from btd_commerce_test.renewals where id=rid for update;if not found then raise exception 'Test renewal not found';end if;
 insert into btd_commerce_test.preservation_accounts(renewal_id,plan_code,due_on,annual_cents)
 select r.id,l.plan,r.due_on,r.annual_cents from btd_commerce_test.renewals r join btd_commerce_test.inventory i on i.id=r.inventory_id join btd_commerce_test.lines l on l.id=i.line_id where r.id=rid on conflict(renewal_id) do nothing;
 select * into acct from btd_commerce_test.preservation_accounts where renewal_id=rid for update;if not found or acct.due_on<>expected then raise exception 'Renewal date changed; refresh and review';end if;
 if action='renew' then amount:=acct.annual_cents;
 update btd_commerce_test.preservation_accounts set due_on=(acct.due_on+interval '1 year')::date,updated_at=now() where renewal_id=rid;
 elsif action='upgrade' then
 select * into current_plan from btd_commerce_test.plans where code=acct.plan_code;
 select * into target from btd_commerce_test.plans where code=p->>'plan_code';
 if not found or target.upgrade_cents<=current_plan.upgrade_cents then raise exception 'Choose a larger catalog storage plan';end if;
 amount:=target.upgrade_cents-current_plan.upgrade_cents;
 update btd_commerce_test.preservation_accounts set plan_code=target.code,annual_cents=target.annual_cents,updated_at=now() where renewal_id=rid;
 elsif action='reminder' then
 window_code:=p->>'window';delta_days:=acct.due_on-today;
 if window_code is null or window_code not in ('30_day','7_day','due_today','overdue','manual_preview') then raise exception 'Invalid reminder window';end if;
 if (window_code='30_day' and delta_days not between 8 and 30) or (window_code='7_day' and delta_days not between 1 and 7) or (window_code='due_today' and delta_days<>0) or (window_code='overdue' and delta_days>=0) then raise exception 'Reminder is outside its date window';end if;
 if exists(select 1 from btd_commerce_test.preservation_events e where e.renewal_id=rid and e.prior_due_on=expected and e.kind='reminder' and e.request_payload->>'window'=window_code) then raise exception 'Reminder preview already exists for this cycle and window';end if;
 else continuity_value:=p->>'continuity';if continuity_value is null or continuity_value not in ('review_needed','guardian_reviewed','contact_reviewed') then raise exception 'Choose a review status';end if;
 update btd_commerce_test.preservation_accounts set continuity=continuity_value,updated_at=now() where renewal_id=rid;
 end if;
 insert into btd_commerce_test.preservation_events(id,renewal_id,actor,kind,prior_due_on,amount_cents,request_payload) values(req,rid,a,action,expected,amount,p);
 return jsonb_build_object('id',req,'duplicate',false,'simulated_amount_cents',amount,'actual_charge_cents',0);
 else raise exception 'Unknown preservation action';end if;
end $function$;
commit;
