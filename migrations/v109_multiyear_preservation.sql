-- V109: Staging-only multiyear manual preservation payments. No real funds or outbound notifications.
ALTER TABLE btd_commerce_test.v90_history ADD COLUMN payment_years integer CHECK (payment_years IS NULL OR (kind IN ('cash','check') AND payment_years BETWEEN 1 AND 10 AND amount_cents > 0 AND mod(amount_cents, nullif(payment_years,0)) = 0));
COMMENT ON COLUMN btd_commerce_test.v90_history.payment_years IS 'Number of annual periods covered by one simulated manual payment. NULL indicates pre-V109 or another action. amount_cents is the full payment.';

CREATE OR REPLACE FUNCTION btd_commerce_test.v90_queue(t date, target uuid DEFAULT NULL::uuid, receipt text DEFAULT NULL::text, prior date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare n int; h btd_commerce_test.v90_history%rowtype;
begin
 perform btd_commerce_test.v90_guard();
 if receipt='receipt' and target is not null and prior is not null then
  select * into h from btd_commerce_test.v90_history where cycle_id=target and prior_due=prior and kind in ('cash','check')
    and payment_years is not null order by created_at desc limit 1;
 end if;
 with eligible as (
  select b.*,coalesce(receipt,case when b.extended_until=t then 'late90' else btd_commerce_test.v90_window(b.due_on-t) end) stage
  from btd_commerce_test.v90_book b
  where (target is null or b.id=target) and (receipt is not null or (b.due_on<=t+30 and (b.extended_until is null or b.extended_until<=t)))
 ), drafts as (
  select e.*,v.channel,case
    when stage='suspended' then 'Your Beyond the Dates memorial has been temporarily suspended. Your memories are safe. Public viewing and uploads will resume after renewal, subject to your sharing settings. To reactivate, sign in or email beyondthedates.life@gmail.com. Never email card details.'
    when stage='receipt' then case when h.payment_years is not null then
     'Simulated '||h.kind||' preservation payment of $'||to_char(h.amount_cents::numeric/100,'FM999999990.00')||' recorded for '||
     h.payment_years||case when h.payment_years=1 then ' year.' else ' years.' end||' Your next renewal is '||e.due_on||'.'
     else 'Renewal recorded in staging. Your next renewal is '||e.due_on||'.' end
    when stage='waived' then 'This year is covered by a waiver. Your next renewal is '||e.due_on||'.'
    else 'Your annual preservation of $'||to_char(e.annual_cents::numeric/100,'FM999999990.00')||
      case when e.due_on=t then ' is due today.' when e.due_on>t then ' is due on '||e.due_on||'.'
      else ' was due on '||e.due_on||'. Your memories are still available.' end ||
      case when stage='late90' then ' Today is your last day of grace. Public viewing and new uploads pause tomorrow unless you renew. For help, email beyondthedates.life@gmail.com.' when e.due_on<=t then ' Public viewing and new uploads pause after '||greatest(e.due_on+90,e.extended_until)||' unless you renew.' else '' end end msg
  from eligible e cross join lateral (values('dashboard',true),('email',e.email_preview),('push',e.push_preview)) v(channel,allowed)
  where e.stage is not null and v.allowed
 )
 insert into btd_commerce_test.v90_previews(cycle_id,due_on,milestone,channel,grace_extra_days,body)
 select id,coalesce(prior,due_on),stage,channel,case when stage in ('late90','suspended') then greatest(0,extended_until-due_on-90) else 0 end,'Preview only · '||msg||' Visit your Family Dashboard for details. No charge was made.'
 from drafts on conflict do nothing;
 get diagnostics n=row_count;
 return n;
end $function$
;

CREATE OR REPLACE FUNCTION btd_commerce_test.v90_api(action text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 a uuid:=auth.uid(); t date:=btd_commerce_test.v90_today(); x btd_commerce_test.v90_book%rowtype;
 h btd_commerce_test.v90_history%rowtype; cid uuid; rid uuid; req uuid; expected date; amount int; ext date; nd date;
 term int:=1; total int; explicit_term boolean:=false; base_due date;
 ticket btd_commerce_test.v91_requests%rowtype; event btd_commerce_test.v92_events%rowtype;
 assisted boolean:=action in ('hosted_test','phone_test'); result text:=p->>'outcome';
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
  if exists(select from btd_commerce_test.v91_requests r where r.cycle_id=cid and r.requester=a and r.due_on=(p->>'expected_due_on')::date
    and r.test_state in ('pending','review') and (r.route<>p->>'route' or r.autopay_info<>(p->>'autopay_info')::boolean))
  then raise exception 'Your existing request is under review. Please wait for a result before changing it.';end if;
  insert into btd_commerce_test.v91_requests as old_request(cycle_id,due_on,requester,route,autopay_info)
   values(cid,(p->>'expected_due_on')::date,a,p->>'route',(p->>'autopay_info')::boolean)
   on conflict(cycle_id,due_on,requester) do update set route=excluded.route,autopay_info=excluded.autopay_info,
    revision=old_request.revision+1, test_state='ready', requested_at=clock_timestamp()
    where old_request.test_state in ('cancelled','declined') or old_request.route<>excluded.route or old_request.autopay_info<>excluded.autopay_info;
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
    'request',(select jsonb_build_object('id',rq.id,'route',rq.route,'autopay_info',rq.autopay_info,'requested_at',rq.requested_at,
       'revision',rq.revision,'test_state',rq.test_state,'draft',btd_commerce_test.v92_draft(rq.route,rq.autopay_info,rq.test_state,b.annual_cents))
     from btd_commerce_test.v91_requests rq where rq.cycle_id=b.id and rq.due_on=b.due_on and rq.requester=b.owner_id),
    'state',btd_commerce_test.v90_status(b.due_on,b.extended_until,t),'email',coalesce(b.email_preview,false),'push',coalesce(b.push_preview,false),
    'history',coalesce((select jsonb_agg(jsonb_build_object('date',e.created_at,'kind',e.kind,'amount_cents',e.amount_cents,'payment_years',e.payment_years,'next_due',e.next_due)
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
    'request',(select jsonb_build_object('id',rq.id,'route',rq.route,'autopay_info',rq.autopay_info,'requested_at',rq.requested_at,
       'revision',rq.revision,'test_state',rq.test_state,'draft',btd_commerce_test.v92_draft(rq.route,rq.autopay_info,rq.test_state,b.annual_cents))
     from btd_commerce_test.v91_requests rq where rq.cycle_id=b.id and rq.due_on=b.due_on and rq.requester=b.owner_id),
    'state',btd_commerce_test.v90_status(b.due_on,b.extended_until,t)) order by b.due_on,b.id) from btd_commerce_test.v90_book b),'[]'::jsonb),
   'history',coalesce((select jsonb_agg(to_jsonb(e)-'actor'-'id' order by e.created_at desc) from btd_commerce_test.v90_history e),'[]'::jsonb),
   'previews',coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from
      (select * from (
         select v.cycle_id,v.due_on,v.milestone,v.channel,v.body,v.state,v.created_at
           from btd_commerce_test.v90_previews v join btd_commerce_test.v90_book current_cycle on current_cycle.id=v.cycle_id
           where v.milestone in ('receipt','waived') or v.due_on=current_cycle.due_on
         union all
         select rq.cycle_id,rq.due_on,'support',rq.route,
           'Draft only · '||btd_commerce_test.v92_draft(rq.route,rq.autopay_info,rq.test_state,b.annual_cents),
           'preview_only',greatest(rq.requested_at,(select max(ev.happened_at) from btd_commerce_test.v92_events ev where ev.ticket=rq.id))
         from btd_commerce_test.v91_requests rq join btd_commerce_test.v90_book b on b.id=rq.cycle_id
           and b.due_on=rq.due_on and b.owner_id=rq.requester where rq.test_state<>'confirmed'
          ) combined order by created_at desc limit 250)n),'[]'::jsonb));
 end if;
 if action='run' and p->'acknowledged'='true'::jsonb then
  if btd_commerce_test.v90_tick()<0 then raise exception 'Preview run failed. Check the scheduler.';end if;
  return jsonb_build_object('mode','simulation_only');
 end if;
 if action is null or action not in ('cash','check','waive','extend','hosted_test','phone_test') or p->'acknowledged' is distinct from 'true'::jsonb
 or jsonb_typeof(p) is distinct from 'object'
 or (p-(case when assisted then array['id','cycle_id','expected_due_on','expected_cents','ticket','revision','currency','outcome','acknowledged']
            when action in ('cash','check') then array['id','cycle_id','expected_due_on','expected_cents','until','acknowledged','years','expected_total_cents']
            else array['id','cycle_id','expected_due_on','expected_cents','until','acknowledged'] end))<>'{}'::jsonb then raise exception 'Confirm a supported staging action';end if;
 cid:=(p->>'cycle_id')::uuid; req:=(p->>'id')::uuid;expected:=(p->>'expected_due_on')::date;amount:=(p->>'expected_cents')::int;
 ext:=(p->>'until')::date;
 if cid is null or req is null or expected is null or amount is null or (ext is not null)<>(action='extend') then raise exception 'Incomplete request';end if;
 -- V109: old one-year clients remain compatible; explicit term always requires an exact reviewed total.
 if action in ('cash','check') then
   explicit_term:=p ?| array['years','expected_total_cents'];
   if explicit_term then
     if jsonb_typeof(p->'years') is distinct from 'number' or coalesce(p->>'years','') !~ '^([1-9]|10)$'
        or jsonb_typeof(p->'expected_total_cents') is distinct from 'number'
        or coalesce(p->>'expected_total_cents','') !~ '^[0-9]{1,10}$'
       then raise exception 'Select 1 to 10 whole years and confirm the total.';end if;
     term:=(p->>'years')::int;
   end if;
   if amount<=0 or amount::bigint*term>2147483647 then raise exception 'Invalid annual amount';end if;
   if explicit_term and (p->>'expected_total_cents')::bigint<>amount::bigint*term then raise exception 'Total changed. Review the payment.';end if;
 end if;
 total:=amount*term;
 perform pg_advisory_xact_lock(hashtextextended(req::text,90));
 -- V91 staff-only confirmation form. Derive the active ticket on the server.
 -- A partial structured event must never fall through to this legacy simulation.
 if assisted and not (p ?| array['ticket','revision','outcome','currency']) then
   select * into event from btd_commerce_test.v92_events where id=req;
   if found then
    if event.actor<>a or event.outcome<>'confirmed' then raise exception 'Event reference already used';end if;
    p:=p||jsonb_build_object('ticket',event.ticket,'revision',event.revision);
   else
    select r.* into ticket from btd_commerce_test.v91_requests r
     join btd_commerce_test.v90_book b on b.id=r.cycle_id and b.owner_id=r.requester and b.due_on=r.due_on
     where r.cycle_id=cid and r.due_on=expected and r.test_state='ready';
    if not found then raise exception 'Refresh and verify the active request. Resolve pending or reviewed attempts first.';end if;
    p:=p||jsonb_build_object('ticket',ticket.id,'revision',ticket.revision);
   end if;
   result:='confirmed';p:=p||jsonb_build_object('currency','USD','outcome',result);
 end if;
 if assisted and (coalesce(result,'') not in ('pending','declined','cancelled','review','confirmed')
    or p->>'currency' is distinct from 'USD' or p->>'ticket' is null or p->>'revision' is null
    or jsonb_typeof(p->'revision') is distinct from 'number' or amount<=0)
    then raise exception 'Review the support request, currency and simulated result.';end if;
 select * into event from btd_commerce_test.v92_events where id=req;
 if found then
  if not assisted or event.actor<>a or event.ticket<>(p->>'ticket')::uuid or event.revision<>(p->>'revision')::int
   or event.amount_cents<>amount or event.outcome<>result or event.route<>(case when action='phone_test' then 'phone' else 'email' end)
   or not exists(select from btd_commerce_test.v91_requests rq where rq.id=event.ticket and rq.cycle_id=cid and rq.due_on=expected)
   then raise exception 'Event reference already used';end if;
  return jsonb_build_object('duplicate',true,'outcome',result,'actual_charge_cents',0);
 end if;
 select * into h from btd_commerce_test.v90_history where id=req;
 if found then
  if assisted or h.actor<>a or h.cycle_id<>cid or h.kind<>action or h.prior_due<>expected or h.grace_until is distinct from ext or h.amount_cents<>total or coalesce(h.payment_years,1)<>term
   then raise exception 'Request already used';end if;
  return jsonb_build_object('duplicate',true,'next_due',h.next_due,'payment_years',h.payment_years,'amount_cents',h.amount_cents,'actual_charge_cents',0);
 end if;
 select renewal_id into rid from btd_commerce_test.v90_cycles where id=cid;
 if rid is not null then perform 1 from btd_commerce_test.renewals where id=rid for update;end if;
 perform 1 from btd_commerce_test.v90_cycles where id=cid for update;
 select * into x from btd_commerce_test.v90_book where id=cid;
 if not found or x.due_on<>expected or x.annual_cents is distinct from amount then raise exception 'Schedule changed. Refresh and review.';end if;
 if assisted then
  select r.* into ticket from btd_commerce_test.v91_requests r
   where r.id=(p->>'ticket')::uuid and r.cycle_id=cid and r.due_on=expected and r.requester=x.owner_id
   and r.revision=(p->>'revision')::integer and r.route=case when action='phone_test' then 'phone' else 'email' end
   for update;
  if not found or ticket.test_state='confirmed' or not exists(select from public.memorials m where m.id=x.memorial_id and m.owner_id=ticket.requester for share)
    then raise exception 'Request changed. Refresh and verify the current owner, channel and amount.';end if;
  if ticket.test_state='review' and result<>'cancelled' then raise exception 'Resolve the review before a new attempt.';end if;
  if ticket.test_state in ('declined','cancelled') then raise exception 'Have the owner request a new attempt.';end if;
  if ticket.test_state='pending' and result='pending' then raise exception 'Already pending. Do not repeat.';end if;
  insert into btd_commerce_test.v92_events(id,ticket,revision,actor,route,amount_cents,outcome)
   values(req,ticket.id,ticket.revision,a,ticket.route,amount,result);
  update btd_commerce_test.v91_requests set test_state=result,revision=revision+1 where id=ticket.id;
  if result<>'confirmed' then
    return jsonb_build_object('duplicate',false,'outcome',result,'actual_charge_cents',0);
  end if;
 elsif action in ('cash','check','waive') and exists(select from btd_commerce_test.v91_requests r where r.cycle_id=cid
  and r.requester=x.owner_id and r.due_on=expected and r.test_state in ('pending','review')) then
  raise exception 'Resolve the open payment review first.';
 end if;
 if action='extend' then
  if ext<=greatest(t,x.due_on+90,x.extended_until) or ext>greatest(t,x.due_on)+366 then raise exception 'Choose a later grace date within one year';end if;
  nd:=x.due_on;
 else
  -- Keep the existing lapsed-account reactivation rule for the first additional year.
  base_due:=case when (x.due_on+interval '1 year')::date<=t then t else x.due_on end;
  nd:=(base_due+make_interval(years=>term))::date;
  if rid is not null then
   insert into btd_commerce_test.preservation_accounts(renewal_id,plan_code,due_on,annual_cents)
   values(rid,x.plan_code,nd,x.annual_cents) on conflict(renewal_id) do update set due_on=excluded.due_on,updated_at=now();
  end if;
 end if;
 update btd_commerce_test.v90_cycles set due_on=nd,extended_until=ext where id=cid;
 insert into btd_commerce_test.v90_history(id,cycle_id,actor,kind,prior_due,next_due,grace_until,amount_cents,payment_years)
 values(req,cid,a,action,x.due_on,nd,ext,total,case when action in ('cash','check') then term else null end);
 if action<>'extend' then
  perform btd_commerce_test.v90_queue(t,cid,case when action='waive' then 'waived' else 'receipt' end,x.due_on);
 end if;
 return jsonb_build_object('duplicate',false,'next_due',nd,'payment_years',case when action in ('cash','check') then term else null end,'amount_cents',total,'actual_charge_cents',0);
end $function$
;

