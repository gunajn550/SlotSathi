create extension if not exists btree_gist;

create table if not exists public.staff_hours (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  opens_at time not null,
  closes_at time not null,
  closed boolean not null default false,
  unique (staff_id, day_of_week),
  check (closes_at > opens_at)
);

create table if not exists public.business_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  min_notice_minutes integer not null default 60 check (min_notice_minutes >= 0),
  max_advance_days integer not null default 90 check (max_advance_days between 1 and 365),
  cancellation_notice_hours integer not null default 12 check (cancellation_notice_hours >= 0),
  email_notifications boolean not null default true,
  whatsapp_notifications boolean not null default false,
  updated_at timestamptz not null default now()
);

create unique index if not exists plans_name_unique on public.plans(name);

insert into public.plans (name, price_monthly, appointment_limit, staff_limit)
values
  ('Free Trial', 0, 30, 1),
  ('Starter', 299, 100, 1),
  ('Growth', 599, 500, 5),
  ('Professional', 999, 2000, 15)
on conflict (name) do update set
  price_monthly = excluded.price_monthly,
  appointment_limit = excluded.appointment_limit,
  staff_limit = excluded.staff_limit,
  active = true;

create unique index if not exists customers_business_phone_unique
  on public.customers (business_id, phone) where phone is not null;

create index if not exists business_members_profile_idx on public.business_members(profile_id, active);
create index if not exists staff_business_active_idx on public.staff(business_id, active);
create index if not exists services_business_active_idx on public.services(business_id, active, online_booking_enabled);
create index if not exists queue_business_status_idx on public.queue_entries(business_id, status, created_at);

alter table public.business_hours enable row level security;
alter table public.business_holidays enable row level security;
alter table public.staff_hours enable row level security;
alter table public.staff_services enable row level security;
alter table public.appointment_events enable row level security;
alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.audit_logs enable row level security;
alter table public.business_settings enable row level security;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_business_member(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.business_members
    where business_id = target and profile_id = auth.uid() and active
  );
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, nullif(new.raw_user_meta_data ->> 'full_name', ''), 'customer')
  on conflict (id) do update
    set full_name = coalesce(public.profiles.full_name, excluded.full_name);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

drop policy if exists "users update own profile" on public.profiles;
revoke update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
create policy "users update own profile fields"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "members read services" on public.services;
create policy "business members manage services"
  on public.services for all to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id))
  with check (public.is_platform_admin() or public.is_business_member(business_id));

drop policy if exists "members read staff" on public.staff;
create policy "business members manage staff"
  on public.staff for all to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id))
  with check (public.is_platform_admin() or public.is_business_member(business_id));

drop policy if exists "business members manage hours" on public.business_hours;
create policy "business members manage hours"
  on public.business_hours for all to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id))
  with check (public.is_platform_admin() or public.is_business_member(business_id));

create policy "business members manage holidays"
  on public.business_holidays for all to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id))
  with check (public.is_platform_admin() or public.is_business_member(business_id));

create policy "business members manage staff hours"
  on public.staff_hours for all to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      where s.id = staff_id and public.is_business_member(s.business_id)
    )
  )
  with check (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      where s.id = staff_id and public.is_business_member(s.business_id)
    )
  );

create policy "business members manage staff services"
  on public.staff_services for all to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      join public.services sv on sv.business_id = s.business_id
      where s.id = staff_id and sv.id = service_id
        and public.is_business_member(s.business_id)
    )
  )
  with check (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      join public.services sv on sv.business_id = s.business_id
      where s.id = staff_id and sv.id = service_id
        and public.is_business_member(s.business_id)
    )
  );

create policy "business members read appointment events"
  on public.appointment_events for select to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.appointments a
      where a.id = appointment_id and public.is_business_member(a.business_id)
    )
  );

create policy "plans are readable"
  on public.plans for select to anon, authenticated using (active or public.is_platform_admin());

create policy "business members read subscriptions"
  on public.subscriptions for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));

create policy "business members read payments"
  on public.payments for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));

create policy "business members read audit logs"
  on public.audit_logs for select to authenticated
  using (public.is_platform_admin() or (business_id is not null and public.is_business_member(business_id)));

create policy "business members read settings"
  on public.business_settings for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));

create policy "business owners manage settings"
  on public.business_settings for all to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.business_members bm
      where bm.business_id = business_settings.business_id
        and bm.profile_id = auth.uid() and bm.active and bm.role = 'owner'
    )
  )
  with check (
    public.is_platform_admin()
    or exists (
      select 1 from public.business_members bm
      where bm.business_id = business_settings.business_id
        and bm.profile_id = auth.uid() and bm.active and bm.role = 'owner'
    )
  );

create or replace function public.bootstrap_business_defaults()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_trial_plan uuid;
begin
  insert into public.business_settings (business_id) values (new.id)
  on conflict (business_id) do nothing;
  select id into v_trial_plan from public.plans where name = 'Free Trial' and active limit 1;
  insert into public.subscriptions (business_id, plan_id, status, starts_at, ends_at)
  values (new.id, v_trial_plan, 'trial', now(), now() + interval '30 days');
  return new;
end;
$$;

drop trigger if exists businesses_bootstrap_defaults on public.businesses;
create trigger businesses_bootstrap_defaults
  after insert on public.businesses
  for each row execute procedure public.bootstrap_business_defaults();

alter table public.queue_entries
  add constraint queue_entries_status_check
  check (status in ('waiting', 'serving', 'completed', 'cancelled'));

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
  if nullif(trim(p_name), '') is null then
    raise exception 'Business name is required';
  end if;
  if exists (select 1 from public.businesses where owner_id = v_user_id) then
    raise exception 'This account already has a business';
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
    values (v_staff_id, v_day, '09:00', '18:00', v_day = 0);
  end loop;

  return v_business_id;
end;
$$;

grant execute on function public.create_business_for_current_user(text, text, text, text) to authenticated;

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
begin
  select * into v_business
  from public.businesses
  where slug = p_slug and active;
  if not found then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', name,
    'description', description,
    'category', category,
    'price', price,
    'duration_minutes', duration_minutes
  ) order by name), '[]'::jsonb)
  into v_services
  from public.services
  where business_id = v_business.id and active and online_booking_enabled;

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
      'timezone', v_business.timezone
    ),
    'services', v_services
  );
end;
$$;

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
begin
  select * into v_business from public.businesses where slug = p_slug and active;
  if not found then return; end if;
  select * into v_service from public.services
  where id = p_service_id and business_id = v_business.id and active and online_booking_enabled;
  if not found then return; end if;
  if p_date < (now() at time zone v_business.timezone)::date
     or p_date > (now() at time zone v_business.timezone)::date + 90 then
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

alter table public.appointments
  add constraint appointments_staff_no_overlap
  exclude using gist (
    staff_id with =,
    tstzrange(start_at, end_at, '[)') with &&
  )
  where (staff_id is not null and status in ('pending', 'confirmed'));

create or replace function public.record_appointment_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.appointment_events (appointment_id, actor_id, new_status, note)
    values (new.id, auth.uid(), new.status, 'Appointment created');
  elsif old.status is distinct from new.status then
    insert into public.appointment_events (appointment_id, actor_id, previous_status, new_status)
    values (new.id, auth.uid(), old.status, new.status);
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_record_event on public.appointments;
create trigger appointments_record_event
  after insert or update of status on public.appointments
  for each row execute procedure public.record_appointment_event();

create or replace function public.create_public_booking(
  p_slug text,
  p_service_id uuid,
  p_staff_id uuid,
  p_starts_at timestamptz,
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
  v_slot record;
  v_customer_id uuid;
  v_appointment public.appointments%rowtype;
begin
  if nullif(trim(p_customer_name), '') is null or nullif(trim(p_phone), '') is null then
    raise exception 'Name and phone number are required';
  end if;

  select * into v_business from public.businesses where slug = p_slug and active;
  if not found then raise exception 'Business not found'; end if;
  perform pg_advisory_xact_lock(hashtext(v_business.id::text));

  select * into v_service from public.services
  where id = p_service_id and business_id = v_business.id and active and online_booking_enabled;
  if not found then raise exception 'This service is not available for online booking'; end if;

  select slot.* into v_slot
  from public.get_available_slots(
    p_slug,
    p_service_id,
    (p_starts_at at time zone v_business.timezone)::date
  ) slot
  where slot.starts_at = p_starts_at
    and (p_staff_id is null or slot.available_staff_id = p_staff_id)
  limit 1;
  if not found then raise exception 'This time is no longer available. Choose another slot.'; end if;

  insert into public.customers (business_id, name, phone, email)
  values (v_business.id, trim(p_customer_name), trim(p_phone), nullif(trim(p_email), ''))
  on conflict (business_id, phone) where phone is not null
  do update set name = excluded.name, email = coalesce(excluded.email, public.customers.email)
  returning id into v_customer_id;

  insert into public.appointments (
    business_id, customer_id, service_id, staff_id, start_at, end_at, status, reference
  )
  values (
    v_business.id,
    v_customer_id,
    v_service.id,
    v_slot.available_staff_id,
    p_starts_at,
    p_starts_at + make_interval(mins => v_service.duration_minutes),
    'confirmed',
    'SS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  )
  returning * into v_appointment;

  return jsonb_build_object(
    'id', v_appointment.id,
    'reference', v_appointment.reference,
    'management_token', v_appointment.management_token,
    'starts_at', v_appointment.start_at,
    'ends_at', v_appointment.end_at,
    'service_name', v_service.name,
    'staff_id', v_slot.available_staff_id,
    'staff_name', v_slot.available_staff_name,
    'business_name', v_business.name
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
    'business_name', b.name,
    'business_slug', b.slug,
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

create or replace function public.cancel_public_booking(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_appointment public.appointments%rowtype;
begin
  update public.appointments
  set status = 'cancelled', updated_at = now()
  where management_token = p_token
    and status in ('pending', 'confirmed')
    and start_at > now()
  returning * into v_appointment;
  if not found then raise exception 'Booking not found or can no longer be cancelled'; end if;
  return jsonb_build_object('reference', v_appointment.reference, 'status', v_appointment.status);
end;
$$;

grant execute on function public.get_public_booking_page(text) to anon, authenticated;
grant execute on function public.get_available_slots(text, uuid, date) to anon, authenticated;
grant execute on function public.create_public_booking(text, uuid, uuid, timestamptz, text, text, text) to anon, authenticated;
grant execute on function public.get_public_booking(text) to anon, authenticated;
grant execute on function public.cancel_public_booking(text) to anon, authenticated;

create or replace function public.create_business_staff(
  p_business_id uuid,
  p_name text,
  p_role text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_staff_id uuid;
  v_day smallint;
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have permission to manage this business';
  end if;
  if nullif(trim(p_name), '') is null then raise exception 'Staff name is required'; end if;

  insert into public.staff (business_id, name, role)
  values (p_business_id, trim(p_name), nullif(trim(p_role), ''))
  returning id into v_staff_id;

  for v_day in 0..6 loop
    insert into public.staff_hours (staff_id, day_of_week, opens_at, closes_at, closed)
    select v_staff_id, v_day, bh.opens_at, bh.closes_at, bh.closed
    from public.business_hours bh
    where bh.business_id = p_business_id and bh.day_of_week = v_day;
  end loop;
  return v_staff_id;
end;
$$;

grant execute on function public.create_business_staff(uuid, text, text) to authenticated;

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
  v_service public.services%rowtype;
  v_customer_id uuid;
  v_appointment_id uuid;
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have permission to book for this business';
  end if;
  if nullif(trim(p_customer_name), '') is null then raise exception 'Customer name is required'; end if;
  if p_starts_at <= now() then raise exception 'Appointment must be in the future'; end if;

  perform pg_advisory_xact_lock(hashtext(p_business_id::text));
  select * into v_service from public.services
  where id = p_service_id and business_id = p_business_id and active;
  if not found then raise exception 'Select an active service'; end if;
  if not exists (
    select 1 from public.staff
    where id = p_staff_id and business_id = p_business_id and active
  ) then raise exception 'Select an active staff member'; end if;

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

grant execute on function public.create_business_appointment(uuid, text, text, uuid, uuid, timestamptz) to authenticated;

create or replace function public.add_walk_in(p_business_id uuid, p_customer_name text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_queue_id uuid;
  v_queue_number text;
  v_count integer;
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have permission to manage this business';
  end if;
  if nullif(trim(p_customer_name), '') is null then raise exception 'Customer name is required'; end if;
  perform pg_advisory_xact_lock(hashtext(p_business_id::text));
  select count(*) + 1 into v_count
  from public.queue_entries
  where business_id = p_business_id
    and created_at::date = (now() at time zone 'Asia/Kolkata')::date;
  v_queue_number := 'W-' || lpad(v_count::text, 3, '0');
  insert into public.queue_entries (business_id, queue_number, customer_name)
  values (p_business_id, v_queue_number, trim(p_customer_name))
  returning id into v_queue_id;
  return v_queue_id;
end;
$$;

grant execute on function public.add_walk_in(uuid, text) to authenticated;
