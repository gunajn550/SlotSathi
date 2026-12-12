create or replace function public.get_restaurant_reservation_slots(
  p_slug text,
  p_date date
)
returns table (starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_business public.businesses%rowtype;
  v_hours public.business_hours%rowtype;
  v_local_start timestamp;
  v_min_notice_minutes integer := 60;
  v_max_advance_days integer := 90;
  v_duration_minutes integer := 90;
  v_slot timestamptz;
  v_is_business_member boolean;
begin
  select * into v_business from public.businesses where slug = p_slug and active;
  if not found then return; end if;
  v_is_business_member := public.is_business_member(v_business.id);

  if lower(regexp_replace(coalesce(v_business.category, ''), '[^a-z0-9]+', '', 'g'))
       not in ('restaurantcafe', 'restaurantandcafe', 'restaurant', 'restaurants', 'cafe', 'food') then
    return;
  end if;

  select min_notice_minutes, max_advance_days, reservation_duration_minutes
  into v_min_notice_minutes, v_max_advance_days, v_duration_minutes
  from public.business_settings
  where business_id = v_business.id;
  if not found then
    v_min_notice_minutes := 60;
    v_max_advance_days := 90;
    v_duration_minutes := 90;
  end if;

  if p_date < (now() at time zone v_business.timezone)::date
     or p_date > (now() at time zone v_business.timezone)::date + v_max_advance_days then
    return;
  end if;
  if exists (
    select 1 from public.business_holidays h
    where h.business_id = v_business.id and h.holiday_date = p_date
  ) then return; end if;

  select * into v_hours from public.business_hours h
  where h.business_id = v_business.id
    and h.day_of_week = extract(dow from p_date)::smallint;
  if not found then
    v_hours.opens_at := time '09:00';
    v_hours.closes_at := time '18:00';
    v_hours.closed := extract(dow from p_date)::smallint = 0;
  end if;
  if v_hours.closed then return; end if;

  for v_local_start in
    select generate_series(
      p_date + v_hours.opens_at,
      p_date + v_hours.closes_at - make_interval(mins => v_duration_minutes),
      interval '15 minutes'
    )
  loop
    v_slot := v_local_start at time zone v_business.timezone;
    if v_slot <= now() then continue; end if;
    if not v_is_business_member
       and v_slot < now() + make_interval(mins => v_min_notice_minutes) then
      continue;
    end if;
    starts_at := v_slot;
    return next;
  end loop;
end;
$$;

grant execute on function public.get_restaurant_reservation_slots(text, date) to anon, authenticated;

create or replace function public.create_restaurant_table(
  p_business_id uuid,
  p_name text,
  p_capacity integer
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_table_id uuid;
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can manage restaurant tables';
  end if;
  if nullif(trim(p_name), '') is null then raise exception 'Table name is required'; end if;
  if p_capacity is null or p_capacity < 1 or p_capacity > 30 then
    raise exception 'Table capacity must be between 1 and 30';
  end if;

  insert into public.restaurant_tables (business_id, name, capacity)
  select p_business_id, trim(p_name), p_capacity
  from public.businesses b
  where b.id = p_business_id
    and lower(regexp_replace(coalesce(b.category, ''), '[^a-z0-9]+', '', 'g'))
      in ('restaurantcafe', 'restaurantandcafe', 'restaurant', 'restaurants', 'cafe', 'food')
  returning id into v_table_id;
  if v_table_id is null then
    raise exception 'This business is not a restaurant or cafe';
  end if;
  return v_table_id;
end;
$$;

revoke all on function public.create_restaurant_table(uuid, text, integer) from public, anon;
grant execute on function public.create_restaurant_table(uuid, text, integer) to authenticated;
