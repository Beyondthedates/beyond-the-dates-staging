begin;
-- Read-only security gates. Public read RPCs are explicitly allowlisted, not blanket revoked.
do $$ begin
 if exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and (n.nspname='public' or n.nspname like 'btd_%') and not c.relrowsecurity) then raise exception 'application table is missing RLS';end if;
 if exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname like 'btd_%' and (has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE'))) then raise exception 'private schema direct grant';end if;
 if exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='v' and (n.nspname='public' or n.nspname like 'btd_%') and (has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('authenticated',c.oid,'SELECT')) and not coalesce(c.reloptions @> array['security_invoker=true'],false)) then raise exception 'client-readable view without invoker';end if;
 if exists(select from pg_proc p where p.pronamespace='public'::regnamespace and p.prosecdef and has_function_privilege('anon',p.oid,'EXECUTE') and (p.proname not in ('get_public_memorial','get_public_memorial_activity','get_public_memorial_family_tree','get_public_memorial_media','get_public_portrait_position','lookup_device') or p.pronargs<>1 or p.proargtypes[0]<>'uuid'::regtype)) then raise exception 'unexpected anonymous elevated RPC';end if;
 if exists(select from storage.buckets where public) then raise exception 'storage must remain private';end if;
 if not exists(select from btd_commerce_test.payment_integration_gate where singleton and environment='staging' and provider is null and not live_enabled and not sandbox_enabled) then raise exception 'payment gates open';end if;
end $$;
select 'PASS V125 expanded application RLS, private grants, invoker views, six approved anonymous RPCs, private buckets and disabled payment gates' as result;
rollback;
