create or replace function public.create_business_for_current_user(
  p_name text,
  p_category text,
  p_phone text default null,
  p_city text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_business_id uuid;
  v_staff_id uuid;
  v_slug text;
  v_owner_name text;
  v_day smallint;
begin
  if v_user_id is null then
    raise exception 'Sign in before creating a business';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user_id::text));

  select id into v_business_id
  from public.businesses
  where owner_id = v_user_id
  order by created_at asc
  limit 1;
  if v_business_id is not null then
    return v_business_id;
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception 'Business name is required';
  end if;

  insert into public.profiles (id, role)
  values (v_user_id, 'owner')
  on conflict (id) do update set role = 'owner';

  select full_name into v_owner_name
  from public.profiles where id = v_user_id;

  v_slug := trim(both '-' from regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g'));
  if v_slug = '' then v_slug := 'business'; end if;
  v_slug := left(v_slug, 40) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  insert into public.businesses (owner_id, name, slug, category, phone, city, timezone)
  values (
    v_user_id,
    trim(p_name),
    v_slug,
    coalesce(nullif(trim(p_category), ''), 'Other'),
    nullif(trim(p_phone), ''),
    nullif(trim(p_city), ''),
    'Asia/Kolkata'
  )
  returning id into v_business_id;

  insert into public.business_members (business_id, profile_id, role)
  values (v_business_id, v_user_id, 'owner');

  insert into public.staff (business_id, profile_id, name, role)
  values (v_business_id, v_user_id, coalesce(nullif(v_owner_name, ''), trim(p_name)), 'Owner')
  returning id into v_staff_id;

  for v_day in 0..6 loop
    insert into public.business_hours (business_id, day_of_week, opens_at, closes_at, closed)
    values (v_business_id, v_day, '09:00', '18:00', v_day = 0);
    insert into public.staff_hours (staff_id, day_of_week, opens_at, closes_at, closed)
    values (v_staff_id, v_day, '09:00', '18:00', v_day = 0)
    on conflict (staff_id, day_of_week)
    do update set
      opens_at = excluded.opens_at,
      closes_at = excluded.closes_at,
      closed = excluded.closed;
  end loop;

  return v_business_id;
end;
$$;

grant execute on function public.create_business_for_current_user(text, text, text, text) to authenticated;
