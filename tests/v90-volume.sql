begin;
-- Staging only. No emails, no uploads. Bulk fixtures are transaction-local.
set local statement_timeout='25s';
do $$ declare
 u uuid:=gen_random_uuid(); t date:=btd_commerce_test.v90_today(); n int; p int; before_email bigint;before_push bigint;payload jsonb; started timestamptz;
begin
 perform btd_commerce_test.v90_guard();
 select count(*) into before_email from public.staging_email_queue;
 select count(*) into before_push from public.staging_push_queue;
 insert into auth.users(id,email,email_confirmed_at,is_anonymous) values(u,u::text||'@example.invalid',now(),false);
 with f as (
  insert into public.memorials(owner_id,full_name,storage_plan_id)
  select u,'Bulk training fixture '||g,'500MB' from generate_series(1,1000) g returning id
 ), batch as (
  select id,row_number() over() i from f
 )
 insert into btd_commerce_test.v90_cycles(memorial_id,started_on,due_on,preference_owner,email_preview,push_preview)
 select id,t-450,case when i<=42 then t+7 when i<=50 then t-14 else t+60 end,u,true,true from batch;
 if (select sum(annual_cents) from btd_commerce_test.v90_book where owner_id=u)<>1000000 then raise exception 'forecast';end if;
 started:=clock_timestamp();
 n:=btd_commerce_test.v90_tick();p:=btd_commerce_test.v90_tick();
 if p<>0 or n<150 then raise exception 'run or dedup failed';end if;
 if (select count(*) from btd_commerce_test.v90_previews v join btd_commerce_test.v90_cycles c on c.id=v.cycle_id where c.preference_owner=u and v.milestone='week')<>126 or
 (select count(*) from btd_commerce_test.v90_previews v join btd_commerce_test.v90_cycles c on c.id=v.cycle_id where c.preference_owner=u and v.milestone='late14')<>24 then raise exception 'preview count';end if;
 if before_email<>(select count(*) from public.staging_email_queue) or before_push<>(select count(*) from public.staging_push_queue) then raise exception 'queue isolation';end if;
 perform set_config('qa.staff',(select user_id::text from btd_commerce_test.staff limit 1),true);
 perform set_config('qa.temp',u::text,true);
 perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
 payload:=public.btd90_preservation('snapshot');
 if jsonb_array_length(payload->'accounts')<1000 or payload::text like '%Bulk training fixture%' then raise exception 'volume/privacy';end if;
 perform set_config('qa.btd_result',jsonb_build_object('accounts',1000,'due',42,'overdue',8,'cents',1000000,'weekly_previews',126,'late_previews',24,'second_run',p)::text,true);
end $$;
set local role authenticated;
do $$ declare s text; enable boolean;begin
 foreach s in array array['support','finance','preservation'] loop
  foreach enable in array array[true,false] loop
   perform set_config('request.jwt.claim.sub',current_setting('qa.staff'),true);
   perform public.btd82_security('permission',jsonb_build_object('user_id',current_setting('qa.temp'),'scope',s,'active',enable,'acknowledged',true));
   perform set_config('request.jwt.claim.sub',current_setting('qa.temp'),true);
   begin
    perform public.btd90_preservation('snapshot');
    if s<>'preservation' or not enable then raise exception 'unexpected staff access';end if;
   exception when insufficient_privilege then if s='preservation' and enable then raise;end if;end;
  end loop;
 end loop;
end $$;
reset role;
select current_setting('qa.btd_result')::jsonb as tested;
rollback;
