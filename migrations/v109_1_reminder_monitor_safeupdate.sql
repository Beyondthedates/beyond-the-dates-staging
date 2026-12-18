-- V109.1 staging: target the monitor singleton; keep pg-safeupdate enabled and preserve function privileges.
CREATE OR REPLACE FUNCTION btd_commerce_test.v90_tick()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n int;
begin
 if not pg_try_advisory_xact_lock(909005) then return 0;end if;
 begin
  perform 1 from btd_commerce_test.v90_cycles c where c.due_on<=btd_commerce_test.v90_today()+30 order by c.id for update;
  n:=btd_commerce_test.v90_queue(btd_commerce_test.v90_today());
  update btd_commerce_test.v90_monitor set last_run=clock_timestamp(),last_success=clock_timestamp(),runs=runs+1,previews=n,error_code=null where singleton is true;
  return n;
 exception when others then
  update btd_commerce_test.v90_monitor set last_run=clock_timestamp(),runs=runs+1,previews=0,error_code=sqlstate where singleton is true;
  return -1;
 end;
end $function$
;
