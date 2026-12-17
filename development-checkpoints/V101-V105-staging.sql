-- V101–V104 staging-only Christmas pilot. No real money, shipments or customer records.
-- Requires the existing V100 verified-user and disabled-payment gate. All tables are private.
create schema btd_christmas_stage;
revoke all on schema btd_christmas_stage from public,anon,authenticated;
grant usage on schema btd_christmas_stage to authenticated;
create table btd_christmas_stage.gifts (
 id uuid primary key default gen_random_uuid(),
 reference text not null unique check(reference ~ '^TEST-[A-Z0-9-]{3,50}$'),
 issuer uuid not null references auth.users(id),
 recipient_hash bytea not null,
 token_hash bytea not null unique,
 state text not null default 'reserved' check(state in ('reserved','claimed','void')),
 issued_at timestamptz not null default now(),
 claimed_at timestamptz,
 recipient uuid references auth.users(id),
 memorial_id uuid unique references public.memorials(id),
 route_id uuid references public.devices(public_id),
 upgrade_state text not null default 'none' check(upgrade_state in ('none','requested','recorded_test','route_verified_test')),
 design text not null default '',
 physical_serial text unique,
 assistance_until timestamptz,
 answers jsonb not null default '{}',
 draft text not null default '',
 draft_revision uuid,
 updated_at timestamptz not null default now()
);
create table btd_christmas_stage.audit (
 id bigint generated always as identity primary key,
 gift_id uuid not null references btd_christmas_stage.gifts(id),
 actor uuid not null,
 event text not null,
 happened_at timestamptz not null default now()
);
create table btd_christmas_stage.attempts (
 actor uuid not null references auth.users(id),
 attempted_at timestamptz not null default now()
);
create index christmas_attempts_actor on btd_christmas_stage.attempts(actor,attempted_at);
create index christmas_recipient on btd_christmas_stage.gifts(recipient);
create index christmas_issuer on btd_christmas_stage.gifts(issuer);
create index christmas_audit_gift on btd_christmas_stage.audit(gift_id,happened_at);
alter table btd_christmas_stage.gifts enable row level security;
alter table btd_christmas_stage.audit enable row level security;
alter table btd_christmas_stage.attempts enable row level security;
revoke all on all tables in schema btd_christmas_stage from public,anon,authenticated;
revoke all on all sequences in schema btd_christmas_stage from public,anon,authenticated;

create function btd_christmas_stage.action(op text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); g btd_christmas_stage.gifts%rowtype; ident uuid; token text; email text; ref text;
 result jsonb; own boolean; helper boolean; vals jsonb; v text; k text; target text; draft_id uuid;
begin
 if not btd_expansion_stage.verified() or not btd_expansion_stage.enabled() then
   raise exception 'Verified staging account required; payments must be disabled' using errcode='42501';
 end if;
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>90000 then raise exception 'Invalid request'; end if;
 if op='catalog' then return btd_expansion_stage.action('catalog','{}');
 elsif op='issue' then
   if not btd_expansion_stage.staff() then raise exception 'Staff only' using errcode='42501';end if;
   if p->'ack' is distinct from 'true'::jsonb then raise exception 'Confirm simulated cash receipt only'; end if;
   ref:=upper(btrim(p->>'reference')); email:=lower(btrim(p->>'email'));
   if ref is null or ref !~ '^TEST-[A-Z0-9-]{3,50}$' or email is null or length(email)>254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Use TEST reference and intended test account email';end if;
   token:=upper(encode(extensions.gen_random_bytes(16),'hex'));
   insert into btd_christmas_stage.gifts(reference,issuer,recipient_hash,token_hash)
     values(ref,u,extensions.digest(email,'sha256'),extensions.digest(token,'sha256')) returning * into g;
   insert into btd_christmas_stage.audit(gift_id,actor,event) values(g.id,u,'reserved_cash_test_7999');
   return jsonb_build_object('id',g.id,'reference',g.reference,'code',token,'mode','simulation_only','cash_cents',7999,'actual_charge_cents',0);
 elsif op='claim' then
   -- Serialize attempt counting and lock the reserved row. Code never enters URL, audit or expansion request.
   perform pg_advisory_xact_lock(hashtextextended(u::text,101));
   if (select count(*) from btd_christmas_stage.attempts a where a.actor=u and a.attempted_at>now()-interval '1 hour')>=10 then
     return jsonb_build_object('ok',false,'message','Too many attempts. Try again later.');
   end if;
   insert into btd_christmas_stage.attempts(actor) values(u);
   token:=upper(regexp_replace(coalesce(p->>'code',''),'[[:space:]-]','','g'));
   select lower(btrim(a.email)) into email from auth.users a where a.id=u;
   if length(token)<>32 or token !~ '^[0-9A-F]{32}$' or email is null then
     return jsonb_build_object('ok',false,'message','Code unavailable for this account.');
   end if;
   select * into g from btd_christmas_stage.gifts x where x.token_hash=extensions.digest(token,'sha256') for update;
   if not found or g.state<>'reserved' or g.recipient_hash<>extensions.digest(email,'sha256') then
     return jsonb_build_object('ok',false,'message','Code unavailable for this account.');
   end if;
   if p->'ack' is distinct from 'true'::jsonb or not coalesce(p->'consent' @> '{"terms":true,"privacy":true,"preservation":true,"liability":true,"backup":true}'::jsonb,false) then raise exception 'Review all current draft notices and confirm rehearsal';end if;
   result:=btd_expansion_stage.action('digital',jsonb_build_object('key',g.id,'name',p->>'name','ack',true,'agreements_ack',true,'agreements',p->'agreements'));
   update btd_christmas_stage.gifts set state='claimed',recipient=u,claimed_at=now(),memorial_id=(result->>'memorial_id')::uuid,route_id=(result->>'route_id')::uuid,updated_at=now() where id=g.id;
   insert into btd_christmas_stage.audit(gift_id,actor,event) values(g.id,u,'claimed_private');
   return jsonb_build_object('ok',true,'id',g.id,'memorial_id',result->>'memorial_id','route_id',result->>'route_id');
 elsif op='mine' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'reference',x.reference,'memorial_id',x.memorial_id,'route_id',x.route_id,'upgrade_state',x.upgrade_state,'design',x.design,'assistance_until',x.assistance_until,'answers',x.answers,'draft',x.draft,'draft_revision',x.draft_revision) order by x.issued_at desc)
      from btd_christmas_stage.gifts x join public.memorials m on m.id=x.memorial_id where x.recipient=u and m.owner_id=u and x.state='claimed'),'[]'::jsonb);
 elsif op='staff_list' then
   if not btd_expansion_stage.staff() then raise exception 'Staff only' using errcode='42501';end if;
   return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'reference',x.reference,'state',x.state,'cash_cents',7999,'upgrade_state',x.upgrade_state,'upgrade_cents',case when x.upgrade_state in ('recorded_test','route_verified_test') then 4001 else 0 end,'route_id',case when x.upgrade_state in ('requested','recorded_test','route_verified_test') and m.owner_id=x.recipient then x.route_id else null end,'design',case when x.upgrade_state<>'none' and m.owner_id=x.recipient then x.design else '' end,'assistance_active',coalesce(x.assistance_until>now() and m.owner_id=x.recipient,false)) order by x.issued_at desc)
     from btd_christmas_stage.gifts x left join public.memorials m on m.id=x.memorial_id where x.issuer=u),'[]'::jsonb);
 end if;
 ident:=(p->>'id')::uuid;
 select * into g from btd_christmas_stage.gifts x where x.id=ident for update;
 if not found then raise exception 'Gift unavailable' using errcode='42501';end if;
 own:=g.state='claimed' and g.recipient=u and exists(select 1 from public.memorials m where m.id=g.memorial_id and m.owner_id=u);
 helper:=g.issuer=u and btd_expansion_stage.staff();
 if op='void' then
   if not helper or g.state<>'reserved' then raise exception 'Gift unavailable' using errcode='42501';end if;
   update btd_christmas_stage.gifts set state='void',updated_at=now() where id=g.id;
 elsif op in ('record_upgrade','verify_route') then
   if not helper or g.state<>'claimed' or not exists(select 1 from public.memorials m join public.devices d on d.memorial_id=m.id where m.id=g.memorial_id and m.owner_id=g.recipient and d.owner_id=g.recipient and d.public_id=g.route_id and d.status='claimed') then raise exception 'Gift unavailable' using errcode='42501';end if;
   if op='record_upgrade' then
     if g.upgrade_state<>'requested' or p->'ack' is distinct from 'true'::jsonb then raise exception 'Confirm requested mock cash upgrade';end if;
     update btd_christmas_stage.gifts set upgrade_state='recorded_test',updated_at=now() where id=g.id;
   else
     target:='https://beyondthedates.github.io/beyond-the-dates-staging/?device='||g.route_id;
     if g.upgrade_state<>'recorded_test' or p->>'nfc' is distinct from target or p->>'qr' is distinct from target or p->'qa' is distinct from 'true'::jsonb or coalesce(p->>'serial','') !~ '^TEST-[A-Z0-9-]{3,50}$' then raise exception 'Confirm matching test routes, serial and physical QA';end if;
     update btd_christmas_stage.gifts set upgrade_state='route_verified_test',physical_serial=p->>'serial',updated_at=now() where id=g.id;
   end if;
 elsif op in ('staff_read','staff_draft') then
   if not helper or g.state<>'claimed' or g.assistance_until is null or g.assistance_until<=now() or not exists(select 1 from public.memorials m where m.id=g.memorial_id and m.owner_id=g.recipient) then raise exception 'Assistance unavailable or revoked' using errcode='42501';end if;
   if op='staff_read' then
     insert into btd_christmas_stage.audit(gift_id,actor,event) values(g.id,u,'staff_read');
     return jsonb_build_object('answers',g.answers,'draft',g.draft);
   end if;
   v:=btrim(p->>'draft');
   if v is null or length(v) not between 1 and 12000 then raise exception 'Enter a draft of up to 12000 characters';end if;
   update btd_christmas_stage.gifts set draft=v,draft_revision=gen_random_uuid(),updated_at=now() where id=g.id;
 else
   if not own then raise exception 'Gift unavailable' using errcode='42501';end if;
   if op='request_upgrade' then
     if g.upgrade_state not in ('none','requested') then raise exception 'Upgrade already recorded';end if;
     v:=coalesce(btrim(p->>'design'),'');if length(v)>2000 then raise exception 'Design notes too long';end if;
     update btd_christmas_stage.gifts set upgrade_state='requested',design=v,updated_at=now() where id=g.id;
   elsif op='answers' then
     vals:=p->'answers';
     if vals is null or jsonb_typeof(vals)<>'object' or octet_length(vals::text)>60000 then raise exception 'Invalid questionnaire';end if;
     for k in select jsonb_object_keys(vals) loop
       if k !~ '^q([1-9]|[1-3][0-9]|40)$' or jsonb_typeof(vals->k)<>'string' or length(vals->>k)>1500 then raise exception 'Invalid questionnaire response';end if;
     end loop;
     update btd_christmas_stage.gifts set answers=vals,updated_at=now() where id=g.id;
   elsif op='grant_help' then
     if p->'ack' is distinct from 'true'::jsonb then raise exception 'Confirm optional access';end if;
     update btd_christmas_stage.gifts set assistance_until=now()+interval '14 days',updated_at=now() where id=g.id;
   elsif op='revoke_help' then
     update btd_christmas_stage.gifts set assistance_until=null,updated_at=now() where id=g.id;
   elsif op='accept_draft' then
     if p->'ack' is distinct from 'true'::jsonb or g.draft_revision is null or (p->>'revision')::uuid is distinct from g.draft_revision or g.draft='' then raise exception 'Review the current draft and confirm';end if;
     -- Never overwrite a live story or publish. Owner must approve privately, and no existing story is replaced silently.
     if not exists(select 1 from public.memorials m where m.id=g.memorial_id and m.owner_id=u and not m.is_published and coalesce(m.biography,'')='') then raise exception 'Memorial must be private with an empty life story; copy the draft manually otherwise';end if;
     perform 1 from public.memorials m where m.id=g.memorial_id and m.owner_id=u and not m.is_published and coalesce(m.biography,'')='' for update;
     if not found or not public.save_life_story(g.memorial_id,g.draft) then raise exception 'Memorial no longer eligible';end if;
     update btd_christmas_stage.gifts set draft='',draft_revision=null,assistance_until=null,updated_at=now() where id=g.id;
   else raise exception 'Unknown operation';end if;
 end if;
 insert into btd_christmas_stage.audit(gift_id,actor,event) values(g.id,u,op);
 return jsonb_build_object('ok',true);
end $$;
revoke all on function btd_christmas_stage.action(text,jsonb) from public,anon,authenticated;
grant execute on function btd_christmas_stage.action(text,jsonb) to authenticated;
create function public.btd_christmas_v105(op text,p jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select btd_christmas_stage.action(op,p)$$;
revoke all on function public.btd_christmas_v105(text,jsonb) from public,anon,authenticated;
grant execute on function public.btd_christmas_v105(text,jsonb) to authenticated;
