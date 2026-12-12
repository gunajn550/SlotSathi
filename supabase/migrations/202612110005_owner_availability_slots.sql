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
begin
  select * into v_business from public.businesses where slug = p_slug and active;
  if not found then return; end if;

  select * into v_service from public.services
  where id = p_service_id
    and business_id = v_business.id
    and active
    and (online_booking_enabled or public.is_business_member(v_business.id));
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
    if v_slot < now() + make_interval(mins => v_min_notice_minutes) then continue; end if;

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

create or replace function public.create_business_appointment(
  p_business_id uuid,
  p_customer_name text,
  p_phone text,
  p_service_id uuid,
  p_staff_id uuid,
  p_starts_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_business public.businesses%rowtype;
  v_service public.services%rowtype;
  v_slot record;
  v_customer_id uuid;
  v_appointment_id uuid;
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have permission to book for this business';
  end if;
  if nullif(trim(p_customer_name), '') is null then raise exception 'Customer name is required'; end if;
  if p_starts_at <= now() then raise exception 'Appointment must be in the future'; end if;

  select * into v_business from public.businesses where id = p_business_id and active;
  if not found then raise exception 'Business not found'; end if;

  perform pg_advisory_xact_lock(hashtext(p_business_id::text));
  select * into v_service from public.services
  where id = p_service_id and business_id = p_business_id and active;
  if not found then raise exception 'Select an active service'; end if;
  if not exists (
    select 1 from public.staff
    where id = p_staff_id and business_id = p_business_id and active
  ) then raise exception 'Select an active staff member'; end if;

  select slot.* into v_slot
  from public.get_available_slots(
    v_business.slug,
    p_service_id,
    (p_starts_at at time zone v_business.timezone)::date
  ) slot
  where slot.starts_at = p_starts_at
    and slot.available_staff_id = p_staff_id
  limit 1;
  if not found then raise exception 'That time slot is no longer available. Choose another slot.'; end if;

  if nullif(trim(p_phone), '') is null then
    insert into public.customers (business_id, name)
    values (p_business_id, trim(p_customer_name))
    returning id into v_customer_id;
  else
    insert into public.customers (business_id, name, phone)
    values (p_business_id, trim(p_customer_name), trim(p_phone))
    on conflict (business_id, phone) where phone is not null
    do update set name = excluded.name
    returning id into v_customer_id;
  end if;

  insert into public.appointments (
    business_id, customer_id, service_id, staff_id, start_at, end_at, status, reference
  )
  values (
    p_business_id, v_customer_id, p_service_id, p_staff_id, p_starts_at,
    p_starts_at + make_interval(mins => v_service.duration_minutes),
    'confirmed',
    'SS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  )
  returning id into v_appointment_id;
  return v_appointment_id;
exception
  when exclusion_violation then
    raise exception 'That staff member already has an appointment at this time';
end;
$$;

grant execute on function public.get_available_slots(text, uuid, date) to anon, authenticated;
grant execute on function public.create_business_appointment(uuid, text, text, uuid, uuid, timestamptz) to authenticated;

create or replace function public.sync_staff_hours_from_business_hours()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.staff_hours (staff_id, day_of_week, opens_at, closes_at, closed)
  select s.id, new.day_of_week, new.opens_at, new.closes_at, new.closed
  from public.staff s
  where s.business_id = new.business_id
  on conflict (staff_id, day_of_week)
  do update set
    opens_at = excluded.opens_at,
    closes_at = excluded.closes_at,
    closed = excluded.closed;
  return new;
end;
$$;

drop trigger if exists business_hours_sync_staff_hours on public.business_hours;
create trigger business_hours_sync_staff_hours
  after insert or update on public.business_hours
  for each row execute function public.sync_staff_hours_from_business_hours();

insert into public.staff_hours (staff_id, day_of_week, opens_at, closes_at, closed)
select s.id, bh.day_of_week, bh.opens_at, bh.closes_at, bh.closed
from public.staff s
join public.business_hours bh on bh.business_id = s.business_id
on conflict (staff_id, day_of_week)
do update set
  opens_at = excluded.opens_at,
  closes_at = excluded.closes_at,
  closed = excluded.closed;
