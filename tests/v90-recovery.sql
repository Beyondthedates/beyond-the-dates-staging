begin;
do $$ declare x jsonb;r record; t text;ok boolean;begin
 perform set_config('request.jwt.claim.sub',(select user_id::text from btd_commerce_test.staff limit 1),true);
 select * into strict r from btd_commerce_test.v90_book where renewal_id is not null limit 1;
 perform public.btd90_preservation('cash', jsonb_build_object('id',gen_random_uuid(),'cycle_id',r.id,'expected_due_on',r.due_on,'expected_cents',r.annual_cents,'acknowledged',true));
 x:=public.btd82_security('backup');
 if (select count(*) from jsonb_array_elements(x->'v90_cycles') e where e->>'memorial_id' is not null)>0 then raise exception 'family rows';end if;
 if not exists(select from jsonb_array_elements(public.btd81_preservation('snapshot')->'accounts') v where v->>'renewal_id'=r.renewal_id::text and (v->>'due_on')::date=(r.due_on+interval '1 year')::date) then raise exception 'V81 readback';end if;
 foreach t in array array['v90_cycles','v90_history','v90_previews'] loop
  execute format('create temporary table %I on commit drop as select * from jsonb_populate_recordset(null::btd_commerce_test.%I,$1)', 'qa_'||t,t) using x->t;
  execute format('select not exists ((select * from pg_temp.%1$I except all select b.* from btd_commerce_test.%2$I b join btd_commerce_test.v90_cycles c on c.id=b.%3$I where c.renewal_id is not null) union all (select b.* from btd_commerce_test.%2$I b join btd_commerce_test.v90_cycles c on c.id=b.%3$I where c.renewal_id is not null except all select * from pg_temp.%1$I))','qa_'||t,t,case when t='v90_cycles' then 'id' else 'cycle_id' end) into ok;
  if not ok or jsonb_array_length(x->t)=0 then raise exception 'restore mismatch %',t;end if;
 end loop;
end $$;
select 'V90 backup scope, recovery and V81 reconciliation' as passed;
rollback;
