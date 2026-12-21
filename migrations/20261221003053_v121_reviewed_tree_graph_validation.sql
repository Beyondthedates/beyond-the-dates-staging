CREATE OR REPLACE FUNCTION public.import_reviewed_family_tree_v119(p_memorial_id uuid, p_root_id uuid, p_members jsonb, p_relationships jsonb, p_confirmed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER
 SET search_path TO ''
AS $function$
declare
  v_ids uuid[];
  v_item jsonb;
  v_id uuid;
  v_name text;
  v_birth date;
  v_death date;
  v_a integer;
  v_b integer;
  v_type text;
  v_n integer;
  v_l integer;
  v_existing integer;
begin
  if auth.uid() is null or not public.can_manage_family_tree(p_memorial_id) then
    raise exception 'Access denied' using errcode='42501';
  end if;
  if p_confirmed is distinct from true then raise exception 'Review and consent are required'; end if;
  if jsonb_typeof(p_members) is distinct from 'array' or jsonb_typeof(p_relationships) is distinct from 'array' then
    raise exception 'Invalid import payload';
  end if;
  v_n := jsonb_array_length(p_members); v_l := jsonb_array_length(p_relationships);
  if v_n not between 1 and 499 or v_l > 1500 or octet_length(p_members::text)>1000000 or octet_length(p_relationships::text)>250000 then
    raise exception 'Import exceeds staging limits';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_memorial_id::text,119));
  if not exists(select 1 from public.memorial_family_members f where f.memorial_id=p_memorial_id and f.id=p_root_id and f.is_memorial_subject) then
    raise exception 'The selected memorial subject changed. Reload the tree.';
  end if;
  select count(*) into v_existing from public.memorial_family_members where memorial_id=p_memorial_id;
  if v_existing+v_n>500 then raise exception 'Tree exceeds 500 people'; end if;
  v_ids:=array[p_root_id];
  for v_item in select value from jsonb_array_elements(p_members) loop
    if jsonb_typeof(v_item) is distinct from 'object' or jsonb_typeof(v_item->'full_name') is distinct from 'string' then raise exception 'Invalid member'; end if;
    v_name:=btrim(v_item->>'full_name');
    if char_length(v_name) not between 1 and 200 or v_name ~ '[[:cntrl:]]' then raise exception 'Invalid member name'; end if;
    if exists(select 1 from public.memorial_family_members f where f.memorial_id=p_memorial_id and lower(regexp_replace(btrim(f.full_name),'[[:space:]]+',' ','g'))=lower(regexp_replace(v_name,'[[:space:]]+',' ','g'))) then
      raise exception 'A selected name already exists. Review duplicates before importing.';
    end if;
    if ((v_item->>'birth_date') is not null and (v_item->>'birth_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') or ((v_item->>'death_date') is not null and (v_item->>'death_date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then raise exception 'Invalid member date'; end if;
    v_birth:=(v_item->>'birth_date')::date; v_death:=(v_item->>'death_date')::date;
    if v_birth>current_date or v_death>current_date or v_death<v_birth then raise exception 'Invalid member dates'; end if;
    insert into public.memorial_family_members(memorial_id,full_name,birth_date,death_date,life_status,is_memorial_subject,is_public)
      values(p_memorial_id,v_name,v_birth,v_death,'deceased',false,false) returning id into v_id;
    v_ids:=array_append(v_ids,v_id);
  end loop;
  for v_item in select value from jsonb_array_elements(p_relationships) loop
    if jsonb_typeof(v_item) is distinct from 'object' or jsonb_typeof(v_item->'a') is distinct from 'number' or jsonb_typeof(v_item->'b') is distinct from 'number' or (v_item->>'a') !~ '^[0-9]{1,3}$' or (v_item->>'b') !~ '^[0-9]{1,3}$' then raise exception 'Invalid relationship index'; end if;
    v_a:=(v_item->>'a')::integer; v_b:=(v_item->>'b')::integer; v_type:=v_item->>'type';
    if v_a<0 or v_a>v_n or v_b<0 or v_b>v_n or v_a=v_b or v_type is null or v_type not in ('parent','adoptive_parent','spouse') then raise exception 'Invalid relationship'; end if;
  end loop;

  -- Reject duplicate/reversed spouse edges and incompatible parent roles.
  if exists (
    select 1 from jsonb_array_elements(p_relationships) e
    group by case when e->>'type'='spouse' then 'spouse' else 'parent-role' end,
      case when e->>'type'='spouse' then least((e->>'a')::int,(e->>'b')::int) else (e->>'a')::int end,
      case when e->>'type'='spouse' then greatest((e->>'a')::int,(e->>'b')::int) else (e->>'b')::int end
    having count(*)>1
  ) then raise exception 'Duplicate or conflicting relationship'; end if;
  -- Bounded transitive reachability over no more than 500 vertices and 1500 edges.
  if exists (
    with recursive edges(a,b) as (
      select (e->>'a')::int,(e->>'b')::int from jsonb_array_elements(p_relationships) e
      where e->>'type' in ('parent','adoptive_parent')
    ), reach(a,b) as (
      select a,b from edges
      union
      select r.a,e.b from reach r join edges e on r.b=e.a
    )
    select 1 from reach where a=b
  ) then raise exception 'Circular parent relationship'; end if;
  for v_item in select value from jsonb_array_elements(p_relationships) loop
    v_a:=(v_item->>'a')::integer; v_b:=(v_item->>'b')::integer; v_type:=v_item->>'type';
    insert into public.memorial_family_relationships(memorial_id,member_id,related_member_id,relationship_type)
      values(p_memorial_id,v_ids[v_a+1],v_ids[v_b+1],v_type);
  end loop;
  return jsonb_build_object('members_added',v_n,'relationships_added',v_l);
end;
$function$;
