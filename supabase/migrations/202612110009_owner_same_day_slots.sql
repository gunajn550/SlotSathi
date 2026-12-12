create or replace function public.get_available_slots(
  p_slug text,
  p_service_id uuid,
  p_date date
)
returns table (starts_at timestamptz, available_staff_id uuid, available_staff_name text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_business public.businesses%rowtype;
  v_service public.services%rowtype;
  v_hours public.business_hours%rowtype;
  v_local_start timestamp;
  v_slot timestamptz;
  v_staff record;
  v_min_notice_minutes integer;
  v_max_advance_days integer;
  v_is_business_member boolean;
begin
  select * into v_business from public.businesses where slug = p_slug and active;
  if not found then return; end if;
  v_is_business_member := public.is_business_member(v_business.id);

  select * into v_service from public.services
  where id = p_service_id
    and business_id = v_business.id
    and active
    and (online_booking_enabled or v_is_business_member);
  if not found then return; end if;

  select min_notice_minutes, max_advance_days
  into v_min_notice_minutes, v_max_advance_days
  from public.business_settings
  where business_id = v_business.id;
  if not found then
    v_min_notice_minutes := 60;
    v_max_advance_days := 90;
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
  if not found or v_hours.closed then return; end if;

  for v_local_start in
    select generate_series(
      p_date + v_hours.opens_at,
      p_date + v_hours.closes_at - make_interval(mins => v_service.duration_minutes),
      interval '15 minutes'
    )
  loop
    v_slot := v_local_start at time zone v_business.timezone;
    if v_slot <= now() then continue; end if;
    if not v_is_business_member
       and v_slot < now() + make_interval(mins => v_min_notice_minutes) then
      continue;
    end if;

    for v_staff in
      select s.id, s.name
      from public.staff s
      join public.staff_hours sh on sh.staff_id = s.id
        and sh.day_of_week = extract(dow from p_date)::smallint
        and not sh.closed
      where s.business_id = v_business.id
        and s.active
        and v_local_start::time >= sh.opens_at
        and (v_local_start + make_interval(mins => v_service.duration_minutes))::time <= sh.closes_at
        and (
          not exists (select 1 from public.staff_services ss where ss.service_id = v_service.id)
          or exists (select 1 from public.staff_services ss where ss.staff_id = s.id and ss.service_id = v_service.id)
        )
        and not exists (
          select 1 from public.appointments a
          where a.staff_id = s.id
            and a.status in ('pending', 'confirmed')
            and tstzrange(a.start_at, a.end_at, '[)')
                && tstzrange(v_slot, v_slot + make_interval(mins => v_service.duration_minutes), '[)')
        )
      order by s.name
    loop
      starts_at := v_slot;
      available_staff_id := v_staff.id;
      available_staff_name := v_staff.name;
      return next;
    end loop;
  end loop;
end;
$$;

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
       not in ('restaurantcafe', 'restaurant', 'restaurants', 'cafe', 'food') then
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

grant execute on function public.get_available_slots(text, uuid, date) to anon, authenticated;
grant execute on function public.get_restaurant_reservation_slots(text, date) to anon, authenticated;
