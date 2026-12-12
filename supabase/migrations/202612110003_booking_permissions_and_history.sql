create or replace function public.is_business_owner(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.business_members
    where business_id = target and profile_id = auth.uid()
      and active and role = 'owner'
  );
$$;

drop policy if exists "users update own profile" on public.profiles;
drop policy if exists "users update own profile fields" on public.profiles;
create policy "users update own profile"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

alter table public.appointments
  alter column management_token set default encode(gen_random_bytes(24), 'hex');

revoke insert, update, delete on public.appointments from anon, authenticated;
grant select on public.appointments to authenticated;
revoke insert, update, delete on public.customers from anon, authenticated;
grant select on public.customers to authenticated;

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
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can manage staff';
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

drop policy if exists "business members manage services" on public.services;
create policy "business members read services"
  on public.services for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));
create policy "business owners manage services"
  on public.services for all to authenticated
  using (public.is_platform_admin() or public.is_business_owner(business_id))
  with check (public.is_platform_admin() or public.is_business_owner(business_id));

drop policy if exists "business members manage staff" on public.staff;
create policy "business members read staff"
  on public.staff for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));
create policy "business owners manage staff"
  on public.staff for all to authenticated
  using (public.is_platform_admin() or public.is_business_owner(business_id))
  with check (public.is_platform_admin() or public.is_business_owner(business_id));

drop policy if exists "business members manage hours" on public.business_hours;
create policy "business members read hours"
  on public.business_hours for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));
create policy "business owners manage hours"
  on public.business_hours for all to authenticated
  using (public.is_platform_admin() or public.is_business_owner(business_id))
  with check (public.is_platform_admin() or public.is_business_owner(business_id));

drop policy if exists "business members manage holidays" on public.business_holidays;
create policy "business members read holidays"
  on public.business_holidays for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));
create policy "business owners manage holidays"
  on public.business_holidays for all to authenticated
  using (public.is_platform_admin() or public.is_business_owner(business_id))
  with check (public.is_platform_admin() or public.is_business_owner(business_id));

drop policy if exists "business members manage staff hours" on public.staff_hours;
create policy "business members read staff hours"
  on public.staff_hours for select to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      where s.id = staff_id and public.is_business_member(s.business_id)
    )
  );
create policy "business owners manage staff hours"
  on public.staff_hours for all to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      where s.id = staff_id and public.is_business_owner(s.business_id)
    )
  )
  with check (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      where s.id = staff_id and public.is_business_owner(s.business_id)
    )
  );

drop policy if exists "business members manage staff services" on public.staff_services;
create policy "business members read staff services"
  on public.staff_services for select to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      where s.id = staff_id and public.is_business_member(s.business_id)
    )
  );
create policy "business owners manage staff services"
  on public.staff_services for all to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      join public.services sv on sv.business_id = s.business_id
      where s.id = staff_id and sv.id = service_id
        and public.is_business_owner(s.business_id)
    )
  )
  with check (
    public.is_platform_admin()
    or exists (
      select 1 from public.staff s
      join public.services sv on sv.business_id = s.business_id
      where s.id = staff_id and sv.id = service_id
        and public.is_business_owner(s.business_id)
    )
  );

drop policy if exists "business owners manage settings" on public.business_settings;
create policy "business owners manage settings"
  on public.business_settings for all to authenticated
  using (public.is_platform_admin() or public.is_business_owner(business_id))
  with check (public.is_platform_admin() or public.is_business_owner(business_id));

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
  v_settings public.business_settings%rowtype;
  v_local_start timestamp;
  v_slot timestamptz;
  v_staff record;
begin
  select * into v_business from public.businesses where slug = p_slug and active;
  if not found then return; end if;
  select * into v_service from public.services
  where id = p_service_id and business_id = v_business.id and active and online_booking_enabled;
  if not found then return; end if;
  select * into v_settings from public.business_settings where business_id = v_business.id;
  if not found then
    v_settings.min_notice_minutes := 60;
    v_settings.max_advance_days := 90;
  end if;
  if p_date < (now() at time zone v_business.timezone)::date
     or p_date > (now() at time zone v_business.timezone)::date + v_settings.max_advance_days then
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
    if v_slot < now() + make_interval(mins => v_settings.min_notice_minutes) then continue; end if;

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

create or replace function public.cancel_public_booking(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_appointment public.appointments%rowtype;
begin
  update public.appointments a
  set status = 'cancelled', updated_at = now()
  where a.management_token = p_token
    and a.status in ('pending', 'confirmed')
    and a.start_at > now() + make_interval(hours => coalesce((
      select bs.cancellation_notice_hours
      from public.business_settings bs
      where bs.business_id = a.business_id
    ), 0))
  returning a.* into v_appointment;
  if not found then raise exception 'Booking not found or cancellation is no longer allowed'; end if;
  return jsonb_build_object('reference', v_appointment.reference, 'status', v_appointment.status);
end;
$$;

create or replace function public.reschedule_public_booking(
  p_token text,
  p_staff_id uuid,
  p_starts_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old public.appointments%rowtype;
  v_business public.businesses%rowtype;
  v_customer public.customers%rowtype;
  v_new_id uuid;
  v_new public.appointments%rowtype;
begin
  select * into v_old
  from public.appointments a
  where a.management_token = p_token
    and a.status in ('pending', 'confirmed')
    and a.start_at > now() + make_interval(hours => coalesce((
      select bs.cancellation_notice_hours
      from public.business_settings bs
      where bs.business_id = a.business_id
    ), 0))
  for update;
  if not found or v_old.start_at <= now() then raise exception 'Booking not found or can no longer be rescheduled'; end if;
  select * into v_business from public.businesses where id = v_old.business_id;
  select * into v_customer from public.customers where id = v_old.customer_id;

  update public.appointments set status = 'cancelled', updated_at = now() where id = v_old.id;
  v_new_id := (public.create_public_booking(
    v_business.slug,
    v_old.service_id,
    p_staff_id,
    p_starts_at,
    v_customer.name,
    v_customer.phone,
    v_customer.email
  ) ->> 'id')::uuid;
  select * into v_new from public.appointments where id = v_new_id;
  return jsonb_build_object(
    'previous_reference', v_old.reference,
    'id', v_new.id,
    'reference', v_new.reference,
    'management_token', v_new.management_token,
    'starts_at', v_new.start_at,
    'service_name', (select name from public.services where id = v_new.service_id),
    'business_name', v_business.name
  );
end;
$$;

alter table public.appointment_events
  add column previous_start_at timestamptz,
  add column new_start_at timestamptz,
  add column previous_staff_id uuid references public.staff(id),
  add column new_staff_id uuid references public.staff(id);

create or replace function public.record_appointment_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.appointment_events (appointment_id, actor_id, new_status, new_start_at, new_staff_id, note)
    values (new.id, auth.uid(), new.status, new.start_at, new.staff_id, 'Appointment created');
  elsif old.status is distinct from new.status then
    insert into public.appointment_events (
      appointment_id, actor_id, previous_status, new_status,
      previous_start_at, new_start_at, previous_staff_id, new_staff_id
    )
    values (
      new.id, auth.uid(), old.status, new.status,
      old.start_at, new.start_at, old.staff_id, new.staff_id
    );
  elsif old.start_at is distinct from new.start_at or old.staff_id is distinct from new.staff_id then
    insert into public.appointment_events (
      appointment_id, actor_id, previous_status, new_status,
      previous_start_at, new_start_at, previous_staff_id, new_staff_id, note
    )
    values (
      new.id, auth.uid(), old.status, new.status,
      old.start_at, new.start_at, old.staff_id, new.staff_id, 'Appointment rescheduled'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_record_event on public.appointments;
create trigger appointments_record_event
  after insert or update on public.appointments
  for each row execute procedure public.record_appointment_event();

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
  v_timezone text;
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have permission to manage this business';
  end if;
  if nullif(trim(p_customer_name), '') is null then raise exception 'Customer name is required'; end if;
  select timezone into v_timezone from public.businesses where id = p_business_id;
  perform pg_advisory_xact_lock(hashtext(p_business_id::text));
  select count(*) + 1 into v_count
  from public.queue_entries
  where business_id = p_business_id
    and (created_at at time zone v_timezone)::date = (now() at time zone v_timezone)::date;
  v_queue_number := 'W-' || lpad(v_count::text, 3, '0');
  insert into public.queue_entries (business_id, queue_number, customer_name)
  values (p_business_id, v_queue_number, trim(p_customer_name))
  returning id into v_queue_id;
  return v_queue_id;
end;
$$;

create or replace function public.reschedule_business_appointment(
  p_business_id uuid,
  p_appointment_id uuid,
  p_staff_id uuid,
  p_starts_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old public.appointments%rowtype;
  v_customer public.customers%rowtype;
  v_new_id uuid;
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have permission to reschedule this appointment';
  end if;
  select * into v_old from public.appointments
  where id = p_appointment_id and business_id = p_business_id
    and status in ('pending', 'confirmed')
  for update;
  if not found then raise exception 'Appointment not found or cannot be rescheduled'; end if;
  if p_starts_at <= now() then raise exception 'Appointment must be in the future'; end if;
  select * into v_customer from public.customers where id = v_old.customer_id;

  update public.appointments set status = 'cancelled', updated_at = now() where id = v_old.id;
  v_new_id := public.create_business_appointment(
    p_business_id,
    v_customer.name,
    v_customer.phone,
    v_old.service_id,
    p_staff_id,
    p_starts_at
  );
  return v_new_id;
end;
$$;

create or replace function public.update_business_appointment_status(
  p_business_id uuid,
  p_appointment_id uuid,
  p_status public.appointment_status
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_appointment public.appointments%rowtype;
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'You do not have permission to update this appointment';
  end if;
  select * into v_appointment
  from public.appointments
  where id = p_appointment_id and business_id = p_business_id
  for update;
  if not found then raise exception 'Appointment not found'; end if;
  if v_appointment.status not in ('pending', 'confirmed') then
    raise exception 'This appointment can no longer be updated';
  end if;
  if v_appointment.status = 'pending' and p_status not in ('confirmed', 'cancelled') then
    raise exception 'Pending appointments can only be confirmed or cancelled';
  end if;
  if v_appointment.status = 'confirmed' and p_status not in ('completed', 'cancelled', 'no_show') then
    raise exception 'This status change is not allowed';
  end if;
  if p_status = 'no_show' and v_appointment.start_at > now() then
    raise exception 'A future appointment cannot be marked as a no-show';
  end if;
  update public.appointments
  set status = p_status, updated_at = now()
  where id = p_appointment_id;
end;
$$;

grant execute on function public.reschedule_public_booking(text, uuid, timestamptz) to anon, authenticated;
grant execute on function public.reschedule_business_appointment(uuid, uuid, uuid, timestamptz) to authenticated;
grant execute on function public.update_business_appointment_status(uuid, uuid, public.appointment_status) to authenticated;
