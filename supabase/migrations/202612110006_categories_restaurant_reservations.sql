alter table public.services
  add column if not exists is_internal boolean not null default false;

create unique index if not exists services_one_internal_per_business
  on public.services (business_id)
  where is_internal;

alter table public.appointments
  add column if not exists party_size smallint
  check (party_size is null or party_size between 1 and 30);

alter table public.business_settings
  add column if not exists reservation_duration_minutes integer not null default 90
  check (reservation_duration_minutes between 30 and 360);

create or replace function public.ensure_restaurant_reservation_service()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if lower(regexp_replace(coalesce(new.category, ''), '[^a-z0-9]+', '', 'g'))
       in ('restaurantcafe', 'restaurant', 'restaurants', 'cafe', 'food') then
    insert into public.services (
      business_id, name, category, price, duration_minutes, active, online_booking_enabled, is_internal
    )
    values (new.id, 'Table reservation', 'Internal reservation', 0, 90, true, false, true)
    on conflict (business_id) where is_internal do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists businesses_ensure_restaurant_reservation_service on public.businesses;
create trigger businesses_ensure_restaurant_reservation_service
  after insert or update of category on public.businesses
  for each row execute function public.ensure_restaurant_reservation_service();

insert into public.services (
  business_id, name, category, price, duration_minutes, active, online_booking_enabled, is_internal
)
select b.id, 'Table reservation', 'Internal reservation', 0, 90, true, false, true
from public.businesses b
where lower(regexp_replace(coalesce(b.category, ''), '[^a-z0-9]+', '', 'g'))
  in ('restaurantcafe', 'restaurant', 'restaurants', 'cafe', 'food')
on conflict (business_id) where is_internal do nothing;

create or replace function public.get_public_booking_page(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_business public.businesses%rowtype;
  v_services jsonb;
  v_reservation_duration integer := 90;
begin
  select * into v_business
  from public.businesses
  where slug = p_slug and active;
  if not found then return null; end if;

  select coalesce(s.reservation_duration_minutes, 90)
  into v_reservation_duration
  from public.business_settings s
  where s.business_id = v_business.id;
  if not found then v_reservation_duration := 90; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', name,
    'description', description,
    'category', category,
    'price', price,
    'duration_minutes', duration_minutes
  ) order by category nulls last, name), '[]'::jsonb)
  into v_services
  from public.services
  where business_id = v_business.id
    and active
    and online_booking_enabled
    and not is_internal;

  return jsonb_build_object(
    'business', jsonb_build_object(
      'id', v_business.id,
      'name', v_business.name,
      'slug', v_business.slug,
      'category', v_business.category,
      'description', v_business.description,
      'phone', v_business.phone,
      'city', v_business.city,
      'state', v_business.state,
      'timezone', v_business.timezone,
      'reservation_duration_minutes', v_reservation_duration
    ),
    'services', v_services
  );
end;
$$;

create or replace function public.get_public_booking(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'reference', a.reference,
    'status', a.status,
    'starts_at', a.start_at,
    'ends_at', a.end_at,
    'party_size', a.party_size,
    'business_name', b.name,
    'business_slug', b.slug,
    'timezone', b.timezone,
    'service_id', a.service_id,
    'service_name', s.name,
    'staff_name', st.name,
    'customer_name', c.name
  )
  from public.appointments a
  join public.businesses b on b.id = a.business_id
  join public.services s on s.id = a.service_id
  left join public.staff st on st.id = a.staff_id
  left join public.customers c on c.id = a.customer_id
  where a.management_token = p_token;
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
begin
  select * into v_business from public.businesses where slug = p_slug and active;
  if not found then return; end if;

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
  if not found or v_hours.closed then return; end if;

  for v_local_start in
    select generate_series(
      p_date + v_hours.opens_at,
      p_date + v_hours.closes_at - make_interval(mins => v_duration_minutes),
      interval '15 minutes'
    )
  loop
    v_slot := v_local_start at time zone v_business.timezone;
    if v_slot < now() + make_interval(mins => v_min_notice_minutes) then continue; end if;
    starts_at := v_slot;
    return next;
  end loop;
end;
$$;

create or replace function public.create_public_restaurant_reservation(
  p_slug text,
  p_starts_at timestamptz,
  p_party_size integer,
  p_customer_name text,
  p_phone text,
  p_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_business public.businesses%rowtype;
  v_service public.services%rowtype;
  v_customer_id uuid;
  v_appointment public.appointments%rowtype;
  v_duration integer := 90;
begin
  if nullif(trim(p_customer_name), '') is null or nullif(trim(p_phone), '') is null then
    raise exception 'Name and phone number are required';
  end if;
  if p_party_size is null or p_party_size < 1 or p_party_size > 30 then
    raise exception 'Party size must be between 1 and 30';
  end if;

  select * into v_business from public.businesses where slug = p_slug and active;
  if not found then raise exception 'Business not found'; end if;
  if lower(regexp_replace(coalesce(v_business.category, ''), '[^a-z0-9]+', '', 'g'))
       not in ('restaurantcafe', 'restaurant', 'restaurants', 'cafe', 'food') then
    raise exception 'This business does not accept restaurant reservations';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_business.id::text));
  select coalesce(reservation_duration_minutes, 90)
  into v_duration
  from public.business_settings
  where business_id = v_business.id;
  if not found then v_duration := 90; end if;

  select * into v_service
  from public.services
  where business_id = v_business.id and is_internal
  limit 1;
  if not found then
    insert into public.services (
      business_id, name, category, price, duration_minutes, active, online_booking_enabled, is_internal
    )
    values (v_business.id, 'Table reservation', 'Internal reservation', 0, v_duration, true, false, true)
    on conflict (business_id) where is_internal do nothing;
    select * into v_service
    from public.services
    where business_id = v_business.id and is_internal
    limit 1;
  end if;

  if not exists (
    select 1
    from public.get_restaurant_reservation_slots(
      p_slug,
      (p_starts_at at time zone v_business.timezone)::date
    ) slot
    where slot.starts_at = p_starts_at
  ) then
    raise exception 'That reservation time is not available. Choose another time.';
  end if;

  insert into public.customers (business_id, name, phone, email)
  values (v_business.id, trim(p_customer_name), trim(p_phone), nullif(trim(p_email), ''))
  on conflict (business_id, phone) where phone is not null
  do update set name = excluded.name, email = coalesce(excluded.email, public.customers.email)
  returning id into v_customer_id;

  insert into public.appointments (
    business_id, customer_id, service_id, staff_id, start_at, end_at, status, reference, party_size
  )
  values (
    v_business.id,
    v_customer_id,
    v_service.id,
    null,
    p_starts_at,
    p_starts_at + make_interval(mins => v_duration),
    'pending',
    'SR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
    p_party_size
  )
  returning * into v_appointment;

  return jsonb_build_object(
    'id', v_appointment.id,
    'reference', v_appointment.reference,
    'management_token', v_appointment.management_token,
    'starts_at', v_appointment.start_at,
    'ends_at', v_appointment.end_at,
    'party_size', v_appointment.party_size,
    'business_name', v_business.name,
    'reservation_duration_minutes', v_duration
  );
end;
$$;

create or replace function public.create_business_restaurant_reservation(
  p_business_id uuid,
  p_customer_name text,
  p_phone text,
  p_party_size integer,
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
  v_customer_id uuid;
  v_appointment_id uuid;
  v_duration integer := 90;
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have permission to book for this business';
  end if;
  if nullif(trim(p_customer_name), '') is null then raise exception 'Customer name is required'; end if;
  if p_party_size is null or p_party_size < 1 or p_party_size > 30 then
    raise exception 'Party size must be between 1 and 30';
  end if;

  select * into v_business from public.businesses where id = p_business_id and active;
  if not found then raise exception 'Business not found'; end if;
  if lower(regexp_replace(coalesce(v_business.category, ''), '[^a-z0-9]+', '', 'g'))
       not in ('restaurantcafe', 'restaurant', 'restaurants', 'cafe', 'food') then
    raise exception 'This business does not accept restaurant reservations';
  end if;
  perform pg_advisory_xact_lock(hashtext(v_business.id::text));

  select coalesce(reservation_duration_minutes, 90)
  into v_duration
  from public.business_settings
  where business_id = v_business.id;
  if not found then v_duration := 90; end if;

  if not exists (
    select 1
    from public.get_restaurant_reservation_slots(
      v_business.slug,
      (p_starts_at at time zone v_business.timezone)::date
    ) slot
    where slot.starts_at = p_starts_at
  ) then
    raise exception 'That reservation time is not available. Choose another time.';
  end if;

  select * into v_service
  from public.services
  where business_id = v_business.id and is_internal
  limit 1;
  if not found then
    insert into public.services (
      business_id, name, category, price, duration_minutes, active, online_booking_enabled, is_internal
    )
    values (v_business.id, 'Table reservation', 'Internal reservation', 0, v_duration, true, false, true)
    on conflict (business_id) where is_internal do nothing;
    select * into v_service
    from public.services
    where business_id = v_business.id and is_internal
    limit 1;
  end if;

  insert into public.customers (business_id, name, phone)
  values (v_business.id, trim(p_customer_name), nullif(trim(p_phone), ''))
  on conflict (business_id, phone) where phone is not null
  do update set name = excluded.name
  returning id into v_customer_id;

  insert into public.appointments (
    business_id, customer_id, service_id, staff_id, start_at, end_at, status, reference, party_size
  )
  values (
    v_business.id, v_customer_id, v_service.id, null, p_starts_at,
    p_starts_at + make_interval(mins => v_duration), 'confirmed',
    'SR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
    p_party_size
  )
  returning id into v_appointment_id;
  return v_appointment_id;
end;
$$;

grant execute on function public.get_restaurant_reservation_slots(text, date) to anon, authenticated;
grant execute on function public.create_public_restaurant_reservation(text, timestamptz, integer, text, text, text) to anon, authenticated;
grant execute on function public.create_business_restaurant_reservation(uuid, text, text, integer, timestamptz) to authenticated;
