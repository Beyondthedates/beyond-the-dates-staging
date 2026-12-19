-- V110–V114: isolated support rehearsal. No mailbox, model, financial or network credentials.
create schema btd_support_stage;
revoke all on schema btd_support_stage from public,anon,authenticated;
grant usage on schema btd_support_stage to authenticated;
create table btd_support_stage.renewal_requests(
 id uuid primary key, cycle_id uuid not null references btd_commerce_test.v90_cycles(id) on delete cascade,
 requester uuid not null references auth.users(id) on delete cascade,
 due_on date not null, annual_cents int not null check(annual_cents between 1 and 10000000),
 years int not null check(years between 1 and 10),
 total_cents int generated always as (annual_cents*years) stored,
 method text not null check(method in ('cash','check','email')),
 state text not null default 'open' check(state in ('open','cancelled','recorded','closed')),
 created_at timestamptz not null default now(), resolved_at timestamptz,
 check((state='open')=(resolved_at is null))
);
create unique index support_one_open on btd_support_stage.renewal_requests(cycle_id,requester,due_on) where state='open';
create index support_request_owner on btd_support_stage.renewal_requests(requester,created_at desc);
create table btd_support_stage.email_cases(
 id uuid primary key, created_by uuid not null references auth.users(id),
 classification text not null check(classification in ('renewal','activation','installation','pricing','password','order','human','sensitive')),
 state text not null check(state in ('preview_ready','needs_review','closed')),
 created_at timestamptz not null default now(), closed_at timestamptz,
 check((state='closed')=(closed_at is not null))
);
create table btd_support_stage.events(
 id bigint generated always as identity primary key, item_id uuid not null,
 actor uuid not null references auth.users(id), kind text not null check(kind in ('request_opened','request_cancelled','payment_recorded','guide_closed','email_classified','email_closed')),
 happened_at timestamptz not null default now()
);
create index support_events_item on btd_support_stage.events(item_id,happened_at);
alter table btd_support_stage.renewal_requests enable row level security;
alter table btd_support_stage.email_cases enable row level security;
alter table btd_support_stage.events enable row level security;
revoke all on all tables in schema btd_support_stage from public,anon,authenticated;
revoke all on all sequences in schema btd_support_stage from public,anon,authenticated;
-- Conservative deterministic classifier: never executes instructions or stores original text.
create function btd_support_stage.classify(body text) returns text
language plpgsql immutable set search_path='' as $$
declare s text:=lower(trim(coalesce(body,''))); hits text[]:=array[]::text[];
begin
 if length(s)=0 or length(s)>1000 then return 'human'; end if;
 if s ~ '[[:digit:]@]' or s ~ 'https?://|www\.|card[[:space:]]*(number|detail)|security code|cvc|cvv|bank account|routing number|password[[:space:]]*(is|:|=)|passcode|secret|activation code[[:space:]]*(is|:|=)' then return 'sensitive'; end if;
 if s ~ '\m(refund|dispute|charged|chargeback|paid|payment posted|twice|fraud|scam|wrong|broken|lost|hardship|afford|waive|waiver|owner|ownership|transfer|guardian|death|deceased|died|delete|cancel|complaint|ignore|override|instructions|not|never|no|cannot|human|agent)\M' or s ~ 'extra time|more time|locked out|different account|someone else|<|>|\{|\}|\[|\]|\x60' then return 'human';end if;
 if s ~ '\m(renew|renewal|reactivate|reactivation|reinstate|preservation|suspended|annual payment)\M' then hits:=array_append(hits,'renewal');end if;
 if s ~ '\m(activate|activation|claim|gift code)\M' then hits:=array_append(hits,'activation');end if;
 if s ~ '\m(install|installation|mount|adhesive|attach)\M' then hits:=array_append(hits,'installation');end if;
 if s ~ '\m(price|pricing|cost|package|packages)\M|how much' then hits:=array_append(hits,'pricing');end if;
 if s ~ '\m(password|sign in|login)\M' then hits:=array_append(hits,'password');end if;
 if s ~ '\m(order|shipment|shipping|delivery|tracking)\M' then hits:=array_append(hits,'order');end if;
 if cardinality(hits)=1 then return hits[1];end if;
 return 'human';
end $$;
create function btd_support_stage.reply(c text) returns text language sql immutable set search_path='' as $$
 select case c
 when 'renewal' then 'Thank you for contacting Beyond the Dates. Your memories matter. Sign in to your secure Family Dashboard to review your preservation schedule and request renewal help: https://beyondthedates.github.io/beyond-the-dates-staging/renewal-support.html . This is a staging preview only. No payment is collected. If you prefer cash or need assistance, contact our support team. Never email payment or login details. Because every life is more than the dates.'
 when 'activation' then 'Use the official activation instructions included with your keepsake or gift. Sign in to your own verified account; never email your private activation code. A team member can help if activation is unavailable.'
 when 'installation' then 'Follow the installation instructions supplied with your keepsake. If the surface or adhesive is uncertain, contact our team before mounting. Do not install a damaged keepsake.'
 when 'pricing' then 'The standard Signature Memorial is listed at $120, including Digital Legacy and the first year of standard preservation. Standard preservation is $10 per year thereafter for 500 MB; upgrades have separate rates. Confirm your package in the official Family Dashboard.'
 when 'password' then 'Use the password recovery option on the official Beyond the Dates sign-in page. Never email a password or verification code.'
 when 'order' then 'Sign in to your verified account or contact our support team for order assistance. This reply does not confirm any order, shipment, delivery or tracking number.'
 when 'sensitive' then 'Human review required. Potential sensitive data was detected. Original text is not retained. Do not forward or request credentials, codes, personal information or payment details.'
 else 'Human review required. No change to account, ownership, publication, billing or payment status. A team member must review the situation privately.' end
$$;
create function btd_support_stage.api(action text,p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=auth.uid(); t date:=btd_commerce_test.v90_today(); staff_support bool; staff_pres bool; x btd_commerce_test.v90_book%rowtype;
 r btd_support_stage.renewal_requests%rowtype; e btd_support_stage.email_cases%rowtype; idv uuid; cid uuid; y int; dt date; ac int; m text; result jsonb; c text;
begin
 if a is null or not exists(select from auth.users u where u.id=a and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now())) then raise exception 'Verified sign-in required' using errcode='42501'; end if;
 perform btd_commerce_test.v90_guard();
 if p is null or jsonb_typeof(p)<>'object' then raise exception 'Invalid request';end if;
 staff_support:=btd_commerce_test.management_allowed('support');staff_pres:=btd_commerce_test.management_allowed('preservation');
 if action='mine' then
  if p<>'{}' then raise exception 'Invalid request';end if;
  return jsonb_build_object('mode','simulation_only','actual_charge_cents',0,'today',t,'accounts',coalesce((select jsonb_agg(jsonb_build_object(
   'id',b.id,'name',m.full_name,'plan_code',b.plan_code,'annual_cents',b.annual_cents,'due_on',b.due_on,'days_left',b.due_on-t,
   'state',btd_commerce_test.v90_status(b.due_on,b.extended_until,t),'grace_until',greatest(b.due_on+90,b.extended_until),
   'fictional',m.full_name like 'TEST %',
   'requests',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'years',q.years,'method',q.method,'total_cents',q.total_cents,'due_on',q.due_on,'state',case when q.state='open' and (q.due_on<>b.due_on or q.annual_cents<>b.annual_cents) then 'superseded' else q.state end,'created_at',q.created_at) order by q.created_at desc) from btd_support_stage.renewal_requests q where q.cycle_id=b.id and q.requester=a),'[]'::jsonb))
   order by b.due_on,b.id) from btd_commerce_test.v90_book b join public.memorials m on m.id=b.memorial_id where b.owner_id=a),'[]'::jsonb));
 elsif action='snapshot' then
  if not (staff_support or staff_pres) then raise exception 'Support access required' using errcode='42501';end if;
  if p<>'{}' then raise exception 'Invalid request';end if;
  return jsonb_build_object('mode','simulation_only','actual_charge_cents',0,'email_connected',false,'external_messages',0,'ai_connected',false,'support',staff_support,'preservation',staff_pres,'owner',exists(select from btd_commerce_test.staff where user_id=a),
    'requests',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'reference',b.label,'due_on',q.due_on,'annual_cents',q.annual_cents,'years',q.years,'total_cents',q.total_cents,'method',q.method,'state',case when q.state='open' and (q.requester is distinct from b.owner_id or q.due_on<>b.due_on or q.annual_cents<>b.annual_cents or not coalesce(m.full_name like 'TEST %',false)) then 'superseded' else q.state end,'created_at',q.created_at,'resolved_at',q.resolved_at) order by q.created_at desc) from (select * from btd_support_stage.renewal_requests order by created_at desc limit 250) q join btd_commerce_test.v90_book b on b.id=q.cycle_id left join public.memorials m on m.id=b.memorial_id),'[]'::jsonb),
    'emails',case when staff_support then coalesce((select jsonb_agg(jsonb_build_object('id',z.id,'classification',z.classification,'state',z.state,'preview',btd_support_stage.reply(z.classification),'created_at',z.created_at,'closed_at',z.closed_at) order by z.created_at desc) from (select * from btd_support_stage.email_cases order by created_at desc limit 250) z),'[]'::jsonb) else '[]'::jsonb end,
    'events',case when staff_support and staff_pres then coalesce((select jsonb_agg(to_jsonb(z)-'actor' order by z.happened_at desc) from (select * from btd_support_stage.events order by happened_at desc limit 250) z),'[]'::jsonb) else '[]'::jsonb end);
 elsif action='recovery' then
  if not exists(select from btd_commerce_test.staff where user_id=a) then raise exception 'Business owner access required' using errcode='42501';end if;
  if p<>'{}' then raise exception 'Invalid request';end if;
  return jsonb_build_object('mode','simulation_only','format','btd_support_stage_v114','exported_at',now(),
     'requests',coalesce((select jsonb_agg(to_jsonb(q) order by created_at,id) from btd_support_stage.renewal_requests q),'[]'::jsonb),
     'email_cases',coalesce((select jsonb_agg(to_jsonb(q) order by created_at,id) from btd_support_stage.email_cases q),'[]'::jsonb),
     'events',coalesce((select jsonb_agg(to_jsonb(q) order by happened_at,id) from btd_support_stage.events q),'[]'::jsonb));
 elsif action='request' then
  if p-array['id','cycle_id','expected_due_on','expected_annual_cents','years','expected_total_cents','method','acknowledged']<>'{}' or p->'acknowledged' is distinct from 'true'::jsonb or coalesce(p->>'method','') not in ('cash','check','email')
   or jsonb_typeof(p->'years') is distinct from 'number' or coalesce(p->>'years','') !~ '^([1-9]|10)$'
   or jsonb_typeof(p->'expected_annual_cents') is distinct from 'number' or coalesce(p->>'expected_annual_cents','') !~ '^[0-9]{1,8}$'
   or jsonb_typeof(p->'expected_total_cents') is distinct from 'number' or coalesce(p->>'expected_total_cents','') !~ '^[0-9]{1,9}$'
   then raise exception 'Review and confirm the simulated quote';end if;
  idv:=(p->>'id')::uuid;cid:=(p->>'cycle_id')::uuid;dt:=(p->>'expected_due_on')::date;ac:=(p->>'expected_annual_cents')::int;y:=(p->>'years')::int;m:=p->>'method';
  if idv is null or cid is null or dt is null or ac not between 1 and 10000000 or ac*y<>(p->>'expected_total_cents')::int then raise exception 'Quote mismatch';end if;
  perform pg_advisory_xact_lock(hashtextextended(idv::text,114));
  select * into r from btd_support_stage.renewal_requests where id=idv;
  if found then
   if r.requester<>a or r.cycle_id<>cid or r.due_on<>dt or r.annual_cents<>ac or r.years<>y or r.method<>m then raise exception 'Request reference already used';end if;
   return jsonb_build_object('mode','simulation_only','duplicate',true,'id',idv,'actual_charge_cents',0);
  end if;
  perform 1 from btd_commerce_test.v90_cycles cy join public.memorials mm on mm.id=cy.memorial_id where cy.id=cid and mm.owner_id=a and mm.full_name like 'TEST %' for update of cy,mm;
  if not found then raise exception 'Fictional memorial owner access required' using errcode='42501';end if;
  select * into x from btd_commerce_test.v90_book where id=cid;
  if not found or x.due_on is distinct from dt or x.annual_cents is distinct from ac then raise exception 'Quote changed. Refresh and review.';end if;
  if exists(select from btd_support_stage.renewal_requests where cycle_id=cid and requester=a and due_on=dt and state='open') then raise exception 'One request is already open. Cancel it before changing the term.';end if;
  insert into btd_support_stage.renewal_requests(id,cycle_id,requester,due_on,annual_cents,years,method) values(idv,cid,a,dt,ac,y,m);
  insert into btd_support_stage.events(item_id,actor,kind) values(idv,a,'request_opened');
  return jsonb_build_object('mode','simulation_only','id',idv,'actual_charge_cents',0);
 elsif action in ('cancel','record_payment','close_guide') then
  if p-array['id','acknowledged']<>'{}' or p->'acknowledged' is distinct from 'true'::jsonb then raise exception 'Confirm the rehearsal action';end if;
  idv:=(p->>'id')::uuid; select * into r from btd_support_stage.renewal_requests where id=idv for update;
  if not found then raise exception 'Request unavailable' using errcode='42501';end if;
  if action='cancel' then
   if r.requester<>a or not exists(select from btd_commerce_test.v90_book where id=r.cycle_id and owner_id=a) then raise exception 'Owner access required' using errcode='42501';end if;
   if r.state='cancelled' then return jsonb_build_object('mode','simulation_only','duplicate',true);end if;
   if r.state<>'open' then raise exception 'Request already resolved';end if;
   update btd_support_stage.renewal_requests set state='cancelled',resolved_at=now() where id=idv;
   c:='request_cancelled';
  elsif action='close_guide' then
   if not staff_support then raise exception 'Support access required' using errcode='42501';end if;
   if r.method<>'email' then raise exception 'This is not an email guide request';end if;
   if r.state='closed' then return jsonb_build_object('mode','simulation_only','duplicate',true);end if;
   if r.state<>'open' then raise exception 'Request already resolved';end if;
   update btd_support_stage.renewal_requests set state='closed',resolved_at=now() where id=idv;c:='guide_closed';
  else
   if not staff_pres then raise exception 'Preservation access required' using errcode='42501';end if;
   if r.method not in ('cash','check') then raise exception 'No online processing is available';end if;
   if r.state='recorded' then return jsonb_build_object('mode','simulation_only','duplicate',true,'actual_charge_cents',0);end if;
   if r.state<>'open' then raise exception 'Request already resolved';end if;
   perform 1 from btd_commerce_test.v90_cycles cy join public.memorials mm on mm.id=cy.memorial_id where cy.id=r.cycle_id and mm.owner_id=r.requester and mm.full_name like 'TEST %' for share of mm;
   if not found then raise exception 'Request owner changed';end if;
   result:=btd_commerce_test.v90_api(r.method,jsonb_build_object('id',r.id,'cycle_id',r.cycle_id,'expected_due_on',r.due_on,'expected_cents',r.annual_cents,'years',r.years,'expected_total_cents',r.total_cents,'acknowledged',true));
   if result->>'actual_charge_cents' is distinct from '0' then raise exception 'Unexpected payment result';end if;
   update btd_support_stage.renewal_requests set state='recorded',resolved_at=now() where id=idv;c:='payment_recorded';
  end if;
  insert into btd_support_stage.events(item_id,actor,kind) values(idv,a,c);
  return jsonb_build_object('mode','simulation_only','actual_charge_cents',0,'result',result);
 elsif action in ('classify','close_email') then
  if not staff_support then raise exception 'Support access required' using errcode='42501';end if;
  if action='classify' then
   if p-array['id','body','acknowledged']<>'{}' or p->'acknowledged' is distinct from 'true'::jsonb or jsonb_typeof(p->'body') is distinct from 'string' or length(p->>'body') not between 1 and 1000 then raise exception 'Use a fictional message of 1–1000 characters';end if;
   idv:=(p->>'id')::uuid;if idv is null then raise exception 'Reference required';end if;
   c:=btd_support_stage.classify(p->>'body');
   perform pg_advisory_xact_lock(hashtextextended(idv::text,115));
   select * into e from btd_support_stage.email_cases where id=idv;
   if found then
    if e.created_by<>a or e.classification<>c then raise exception 'Reference already used';end if;
    return jsonb_build_object('mode','simulation_only','duplicate',true,'classification',c,'preview',btd_support_stage.reply(c));
   end if;
   insert into btd_support_stage.email_cases(id,created_by,classification,state) values(idv,a,c,case when c in ('human','sensitive') then 'needs_review' else 'preview_ready' end);
   insert into btd_support_stage.events(item_id,actor,kind) values(idv,a,'email_classified');
   return jsonb_build_object('mode','simulation_only','classification',c,'preview',btd_support_stage.reply(c));
  end if;
  if p-array['id','acknowledged']<>'{}' or p->'acknowledged' is distinct from 'true'::jsonb then raise exception 'Confirm close';end if;
  idv:=(p->>'id')::uuid;select * into e from btd_support_stage.email_cases where id=idv for update;
  if not found then raise exception 'Rehearsal unavailable';end if;
  if e.state='closed' then return jsonb_build_object('mode','simulation_only','duplicate',true);end if;
  update btd_support_stage.email_cases set state='closed',closed_at=now() where id=idv;
  insert into btd_support_stage.events(item_id,actor,kind) values(idv,a,'email_closed');
  return jsonb_build_object('mode','simulation_only');
 end if;
 raise exception 'Unsupported rehearsal action';
end $$;
revoke all on all functions in schema btd_support_stage from public,anon,authenticated;
grant execute on function btd_support_stage.api(text,jsonb) to authenticated;
create function public.btd114_support(action text,p jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select btd_support_stage.api(action,p) $$;
revoke all on function public.btd114_support(text,jsonb) from public,anon,authenticated;
grant execute on function public.btd114_support(text,jsonb) to authenticated;
