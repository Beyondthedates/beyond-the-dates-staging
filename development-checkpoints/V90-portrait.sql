-- Additional check for the separately uploaded featured portrait. The edge forwards the owner's JWT.
create function btd_commerce_test.v90_portrait(mid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.memorials m join auth.users u on u.id=m.owner_id
 left join btd_commerce_test.v90_cycles c on c.memorial_id=m.id
 where m.id=mid and u.id=auth.uid() and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=now())
 and (c.id is null or btd_commerce_test.v90_status(c.due_on,c.extended_until,btd_commerce_test.v90_today())<>'uploads_paused'))
$$;
create function public.btd90_portrait_allowed(mid uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select btd_commerce_test.v90_portrait(mid)
$$;
revoke all on function btd_commerce_test.v90_portrait(uuid), public.btd90_portrait_allowed(uuid) from public,anon,authenticated,service_role;
grant execute on function btd_commerce_test.v90_portrait(uuid), public.btd90_portrait_allowed(uuid) to authenticated;
notify pgrst,'reload schema';
