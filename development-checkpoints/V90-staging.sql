-- V90.1 • Staging only. No gateways, addresses, card details or family content.
do $$
begin
 if not exists(select from btd_commerce_test.payment_integration_gate where singleton and environment='staging' and provider is null and not live_enabled and not sandbox_enabled) then raise exception 'Closed staging gate required'; end if;
end $$;

create table btd_commerce_test.v90_cycles (
 id uuid primary key default gen_random_uuid(),
 memorial_id uuid unique references public.memorials(id) on delete cascade,
 renewal_id uuid unique references btd_commerce_test.renewals(id) on delete cascade,
 started_on date not null, due_on date not null, extended_until date,
 preference_owner uuid, email_preview boolean not null default false, push_preview boolean not null default false,
 check(num_nonnulls(memorial_id,renewal_id)=1), check(due_on>started_on),
 check(extended_until is null or extended_until>due_on+90)
);
create table btd_commerce_test.v90_history (
 id uuid primary key, cycle_id uuid not null references btd_commerce_test.v90_cycles(id) on delete cascade,
 actor uuid not null, kind text not null check(kind in ('cash','check','renew','waive','extend')),
 prior_due date not null, next_due date not null, grace_until date, amount_cents int not null check(amount_cents>=0),
 actual_charge_cents int not null default 0 check(actual_charge_cents=0),
 created_at timestamptz not null default clock_timestamp(),
 check((kind='extend' and grace_until is not null and prior_due=next_due) or (kind<>'extend' and next_due>prior_due and grace_until is null))
);
create index v90_history_cycle on btd_commerce_test.v90_history(cycle_id,created_at desc);
create unique index v90_once_per_year on btd_commerce_test.v90_history(cycle_id,prior_due) where kind<>'extend';
create table btd_commerce_test.v90_previews (
 cycle_id uuid not null references btd_commerce_test.v90_cycles(id) on delete cascade,
 due_on date not null, milestone text not null check(milestone in ('early','week','today','late14','late30','late90','receipt','waived')),
 channel text not null check(channel in ('dashboard','email','push')), body text not null,
 state text not null default 'preview_only' check(state='preview_only'),
 created_at timestamptz not null default clock_timestamp(),
 primary key(cycle_id,due_on,milestone,channel)
);
create table btd_commerce_test.v90_monitor (
 singleton boolean primary key default true check(singleton), last_run timestamptz,
 last_success timestamptz, runs bigint not null default 0, previews int not null default 0, error_code text
);
insert into btd_commerce_test.v90_monitor default values;

do $$ declare t text;begin
 foreach t in array array['v90_cycles','v90_history','v90_previews','v90_monitor'] loop
  execute format('alter table btd_commerce_test.%I enable row level security',t);
  execute format('revoke all on btd_commerce_test.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
create function btd_commerce_test.v90_today() returns date language sql stable set search_path='' as $$
 select (now() at time zone 'America/Chicago')::date
$$;
create function btd_commerce_test.v90_activate() returns trigger language plpgsql security definer set search_path='' as $$
declare d date; linked uuid;
begin
 if tg_table_name='devices' then
  if new.memorial_id is not null and new.activated_at is not null and new.status='claimed' then
   d:=(new.activated_at at time zone 'America/Chicago')::date;
   insert into btd_commerce_test.v90_cycles(memorial_id,started_on,due_on)
    values(new.memorial_id,d,(d+interval '1 year')::date) on conflict(memorial_id) do nothing;
  end if;
 elsif new.claimed_at is not null then
  d:=(new.claimed_at at time zone 'America/Chicago')::date;
  perform 1 from btd_commerce_test.renewals where id=new.renewal_id for update;
  insert into btd_commerce_test.v90_cycles(renewal_id,started_on,due_on,email_preview,push_preview)
   values(new.renewal_id,d,(d+interval '1 year')::date,true,true) on conflict(renewal_id) do nothing returning renewal_id into linked;
  if linked is not null then
   insert into btd_commerce_test.preservation_accounts(renewal_id,plan_code,due_on,annual_cents)
   select r.id,l.plan,(d+interval '1 year')::date,r.annual_cents from btd_commerce_test.renewals r
   join btd_commerce_test.inventory i on i.id=r.inventory_id join btd_commerce_test.lines l on l.id=i.line_id where r.id=linked
   on conflict(renewal_id) do update set due_on=excluded.due_on,updated_at=now();
  end if;
 end if;
 return new;
end $$;
create trigger v90_first_device after insert or update of status,activated_at,memorial_id on public.devices
 for each row execute function btd_commerce_test.v90_activate();
create trigger v90_first_rehearsal after insert or update of claimed_at on btd_commerce_test.rehearsal_links
 for each row execute function btd_commerce_test.v90_activate();

-- Only metadata in private staging. Do not rewrite existing devices or memorials.
insert into btd_commerce_test.v90_cycles(memorial_id,started_on,due_on)
 select memorial_id,d,(d+interval '1 year')::date from
 (select memorial_id,min((activated_at at time zone 'America/Chicago')::date) d from public.devices
 where status='claimed' and memorial_id is not null and activated_at is not null group by memorial_id) a
 on conflict(memorial_id) do nothing;
-- Historical training orders without a claim table keep the V81 anniversary.
insert into btd_commerce_test.v90_cycles(renewal_id,started_on,due_on,email_preview,push_preview)
 select r.id,coalesce(a.first_day,(r.due_on-interval '1 year')::date),coalesce((a.first_day+interval '1 year')::date,r.due_on),true,true
 from btd_commerce_test.renewals r left join lateral
 (select count(*) n,min((claimed_at at time zone 'America/Chicago')::date) first_day from btd_commerce_test.rehearsal_links where renewal_id=r.id) a on true
 where a.n=0 or a.first_day is not null on conflict(renewal_id) do nothing;
create view btd_commerce_test.v90_book with(security_invoker=true) as
 select c.id,c.memorial_id,c.renewal_id,m.owner_id,c.started_on,coalesce(pa.due_on,c.due_on) due_on,
 c.extended_until,coalesce(pa.plan_code,l.plan,m.storage_plan_id) plan_code,
 coalesce(pa.annual_cents,r.annual_cents,s.annual_price_cents) annual_cents,
 case when c.memorial_id is null then coalesce(i.serial,'Training') else 'Family '||left(c.id::text,8) end label,
 case when c.memorial_id is null then greatest(1,(select count(*) from btd_commerce_test.rehearsal_links rl where rl.renewal_id=c.renewal_id and rl.claimed_at is not null))
 else (select count(*) from public.devices d where d.memorial_id=c.memorial_id and d.status='claimed') end devices,
 c.email_preview and (c.memorial_id is null or c.preference_owner=m.owner_id) email_preview,
 c.push_preview and (c.memorial_id is null or c.preference_owner=m.owner_id) push_preview
 from btd_commerce_test.v90_cycles c left join public.memorials m on m.id=c.memorial_id
 left join public.storage_plans s on s.id=m.storage_plan_id
 left join btd_commerce_test.renewals r on r.id=c.renewal_id
 left join btd_commerce_test.inventory i on i.id=r.inventory_id left join btd_commerce_test.lines l on l.id=i.line_id
 left join btd_commerce_test.preservation_accounts pa on pa.renewal_id=c.renewal_id;
revoke all on btd_commerce_test.v90_book from public,anon,authenticated,service_role;

-- V90.2 • Day 90 is included. Catch up only the most recent eligible window.
create function btd_commerce_test.v90_window(days_left int) returns text language sql immutable strict set search_path='' as $$
 select case when days_left>30 then null when days_left>7 then 'early' when days_left>0 then 'week'
 when days_left=0 then 'today' when days_left> -14 then null when days_left> -30 then 'late14'
 when days_left> -90 then 'late30' else 'late90' end
$$;
create function btd_commerce_test.v90_status(d date,ext date,t date) returns text language sql immutable set search_path='' as $$
 select case when t>d+90 and t>coalesce(ext,d+90) then 'uploads_paused' when t>d and ext>=t then 'extended'
 when t>d then 'grace' when t=d then 'due_today' when t>=d-30 then 'due_soon' else 'current' end
$$;
create function btd_commerce_test.v90_guard() returns void language plpgsql stable set search_path='' as $$
begin
 if not exists(select 1 from btd_commerce_test.payment_integration_gate where singleton and environment='staging'
 and not sandbox_enabled and not live_enabled and provider is null) then raise exception 'Staging gate closed. No action taken.';end if;
end $$;
create function btd_commerce_test.v90_upload() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from btd_commerce_test.v90_cycles c where c.memorial_id=new.memorial_id
 and btd_commerce_test.v90_status(c.due_on,c.extended_until,btd_commerce_test.v90_today())='uploads_paused') then
  raise exception 'New uploads are paused. Existing memories and downloads are still available. Check preservation in your Family Dashboard.' using errcode='P0001';
 end if;
 return new;
end $$;
create trigger v90_preservation_upload before insert on public.gallery_upload_reservations
 for each row execute function btd_commerce_test.v90_upload();

-- Local rows only. No push token, email address, provider, HTTP call or delivery queue.
create function btd_commerce_test.v90_queue(t date, target uuid default null, receipt text default null, prior date default null)
returns int language plpgsql set search_path='' as $$
declare n int;
begin
 perform btd_commerce_test.v90_guard();
 with eligible as (
  select b.*,coalesce(receipt,btd_commerce_test.v90_window(b.due_on-t)) stage
  from btd_commerce_test.v90_book b
  where (target is null or b.id=target) and (receipt is not null or (b.due_on<=t+30 and (b.extended_until is null or b.extended_until<t)))
 ), drafts as (
  select e.*,v.channel,case
    when stage='receipt' then 'Renewal recorded in staging. Your next renewal is '||e.due_on||'.'
    when stage='waived' then 'This year is covered by a waiver. Your next renewal is '||e.due_on||'.'
    else 'Your annual preservation of $'||to_char(e.annual_cents::numeric/100,'FM999999990.00')||
      case when e.due_on=t then ' is due today.' when e.due_on>t then ' is due on '||e.due_on||'.'
      else ' was due on '||e.due_on||'. Your memories are still available.' end ||
      case when stage='late90' then ' New uploads pause after '||greatest(e.due_on+90,e.extended_until)||'.' else '' end end msg
  from eligible e cross join lateral (values('dashboard',true),('email',e.email_preview),('push',e.push_preview)) v(channel,allowed)
  where e.stage is not null and v.allowed
 )
 insert into btd_commerce_test.v90_previews(cycle_id,due_on,milestone,channel,body)
 select id,coalesce(prior,due_on),stage,channel,'Preview only · '||msg||' Visit your Family Dashboard for details. No charge was made.'
 from drafts on conflict do nothing;
 get diagnostics n=row_count;
 return n;
end $$;
create function btd_commerce_test.v90_tick() returns int language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if not pg_try_advisory_xact_lock(909005) then return 0;end if;
 begin
  perform 1 from btd_commerce_test.v90_cycles c where c.due_on<=btd_commerce_test.v90_today()+30 order by c.id for update;
  n:=btd_commerce_test.v90_queue(btd_commerce_test.v90_today());
  update btd_commerce_test.v90_monitor set last_run=clock_timestamp(),last_success=clock_timestamp(),runs=runs+1,previews=n,error_code=null;
  return n;
 exception when others then
  update btd_commerce_test.v90_monitor set last_run=clock_timestamp(),runs=runs+1,previews=0,error_code=sqlstate;
  return -1;
 end;
end $$;
-- Mirror existing V81 rehearsal renewals so the two consoles cannot split schedules.
create function btd_commerce_test.v90_mirror() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid;
begin
 if new.kind='renew' then
  update btd_commerce_test.v90_cycles set due_on=(new.prior_due_on+interval '1 year')::date,extended_until=null
   where renewal_id=new.renewal_id returning id into cid;
  if cid is null then raise exception 'First activate the linked training keepsake';end if;
  insert into btd_commerce_test.v90_history(id,cycle_id,actor,kind,prior_due,next_due,amount_cents)
   values(new.id,cid,new.actor,'renew',new.prior_due_on,(new.prior_due_on+interval '1 year')::date,new.amount_cents);
  perform btd_commerce_test.v90_queue(btd_commerce_test.v90_today(),cid,'receipt',new.prior_due_on);
 end if;
 return new;
end $$;
create trigger v90_record_legacy after insert on btd_commerce_test.preservation_events for each row execute function btd_commerce_test.v90_mirror();

-- V90.3–4 • Return only role-specific projections. Public wrappers are invokers.
create function btd_commerce_test.v90_api(action text,p jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 a uuid:=auth.uid(); t date:=btd_commerce_test.v90_today(); x btd_commerce_test.v90_book%rowtype;
 h btd_commerce_test.v90_history%rowtype; cid uuid; rid uuid; req uuid; expected date; amount int; ext date; nd date;
begin
 if a is null or not exists(select from auth.users u where u.id=a and u.email_confirmed_at is not null
 and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()))
 then raise exception 'Verified sign-in required' using errcode='42501';end if;
 perform btd_commerce_test.v90_guard();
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
    'state',btd_commerce_test.v90_status(b.due_on,b.extended_until,t)) order by b.due_on,b.id) from btd_commerce_test.v90_book b),'[]'::jsonb),
   'history',coalesce((select jsonb_agg(to_jsonb(e)-'actor'-'id' order by e.created_at desc) from btd_commerce_test.v90_history e),'[]'::jsonb),
   'previews',coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from
      (select * from btd_commerce_test.v90_previews order by created_at desc limit 250)n),'[]'::jsonb));
 end if;
 if action='run' and p->'acknowledged'='true'::jsonb then
  if btd_commerce_test.v90_tick()<0 then raise exception 'Preview run failed. Check the scheduler.';end if;
  return jsonb_build_object('mode','simulation_only');
 end if;
 if action is null or action not in ('cash','check','waive','extend') or p->'acknowledged' is distinct from 'true'::jsonb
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
end $$;
create function public.btd90_preservation(action text,p jsonb default '{}'::jsonb) returns jsonb
 language sql security invoker set search_path='' as $$select btd_commerce_test.v90_api(action,p)$$;

-- V90.5 • Extend the owner-only training recovery export. No family rows or preferences.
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
 end loop;
 return result||jsonb_build_object(
 'v90_cycles',coalesce((select jsonb_agg(to_jsonb(v)) from btd_commerce_test.v90_cycles v where v.renewal_id is not null),'[]'::jsonb),
 'v90_history',coalesce((select jsonb_agg(to_jsonb(h)) from btd_commerce_test.v90_history h join btd_commerce_test.v90_cycles c on c.id=h.cycle_id where c.renewal_id is not null),'[]'::jsonb),
 'v90_previews',coalesce((select jsonb_agg(to_jsonb(n)) from btd_commerce_test.v90_previews n join btd_commerce_test.v90_cycles c on c.id=n.cycle_id where c.renewal_id is not null),'[]'::jsonb));
 else raise exception 'Unknown security action';end if;
end $function$
;

do $$ declare f regprocedure;begin
 for f in select oid::regprocedure from pg_proc where pronamespace='btd_commerce_test'::regnamespace and left(proname,4)='v90_' loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
revoke all on function public.btd90_preservation(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function btd_commerce_test.v90_api(text,jsonb),public.btd90_preservation(text,jsonb) to authenticated;

-- One private daily worker, 08:15 or 09:15 in Chicago depending on DST.
select cron.schedule('btd-v90-preservation-preview','15 14 * * *','select btd_commerce_test.v90_tick()');
do $$ begin if btd_commerce_test.v90_tick()<0 then raise exception 'Initial preview run failed';end if;end $$;
notify pgrst,'reload schema';
