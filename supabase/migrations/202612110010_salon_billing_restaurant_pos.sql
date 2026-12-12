alter table public.appointments
  add column if not exists service_price_snapshot integer not null default 0
    check (service_price_snapshot >= 0),
  add column if not exists restaurant_table_id uuid;

update public.appointments a
set service_price_snapshot = s.price
from public.services s
where s.id = a.service_id
  and a.service_price_snapshot = 0
  and s.price > 0;

create or replace function public.snapshot_appointment_service_price()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    select s.price into new.service_price_snapshot
    from public.services s
    where s.id = new.service_id and s.business_id = new.business_id;
    if not found then raise exception 'Service not found for this business'; end if;
  elsif new.service_id is distinct from old.service_id then
    select s.price into new.service_price_snapshot
    from public.services s
    where s.id = new.service_id and s.business_id = new.business_id;
    if not found then raise exception 'Service not found for this business'; end if;
  end if;
  return new;
end;
$$;

drop trigger if exists appointments_snapshot_service_price on public.appointments;
create trigger appointments_snapshot_service_price
  before insert or update of service_id on public.appointments
  for each row execute function public.snapshot_appointment_service_price();

alter table public.staff
  add column if not exists commission_percent numeric(5, 2) not null default 0
    check (commission_percent between 0 and 100);

create table public.restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  capacity smallint not null check (capacity between 1 and 30),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, name)
);

alter table public.appointments
  add constraint appointments_restaurant_table_fk
  foreign key (restaurant_table_id) references public.restaurant_tables(id) on delete set null;

create index appointments_restaurant_table_time_idx
  on public.appointments (restaurant_table_id, start_at, end_at)
  where restaurant_table_id is not null;

create table public.restaurant_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  table_id uuid not null references public.restaurant_tables(id),
  reservation_id uuid references public.appointments(id) on delete set null,
  customer_name text not null,
  status text not null default 'open'
    check (status in ('open', 'preparing', 'ready', 'served', 'closed', 'cancelled')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index restaurant_orders_one_per_reservation
  on public.restaurant_orders (reservation_id)
  where reservation_id is not null and status <> 'cancelled';
create index restaurant_orders_business_status_idx
  on public.restaurant_orders (business_id, status, created_at desc);

create or replace function public.prevent_restaurant_reservation_cancellation_with_open_order()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.party_size is not null
     and new.status in ('cancelled', 'no_show')
     and old.status not in ('cancelled', 'no_show')
     and exists (
       select 1 from public.restaurant_orders o
       where o.reservation_id = new.id
         and o.status not in ('closed', 'cancelled')
     ) then
    raise exception 'A reservation with an open order cannot be cancelled or marked no-show';
  end if;
  return new;
end;
$$;

create trigger appointments_prevent_restaurant_cancellation
  before update of status on public.appointments
  for each row execute function public.prevent_restaurant_reservation_cancellation_with_open_order();

create table public.restaurant_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.restaurant_orders(id) on delete cascade,
  service_id uuid not null references public.services(id),
  quantity smallint not null check (quantity between 1 and 99),
  unit_price integer not null check (unit_price >= 0),
  created_at timestamptz not null default now(),
  unique (order_id, service_id)
);

create table public.business_bills (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  appointment_id uuid references public.appointments(id),
  restaurant_order_id uuid references public.restaurant_orders(id),
  staff_id uuid references public.staff(id) on delete set null,
  subtotal integer not null check (subtotal >= 0),
  total integer not null check (total >= 0),
  commission_percent numeric(5, 2) not null default 0
    check (commission_percent between 0 and 100),
  commission_amount integer not null default 0 check (commission_amount >= 0),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'partial', 'paid')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(appointment_id, restaurant_order_id) = 1)
);

create unique index business_bills_one_per_appointment
  on public.business_bills (appointment_id)
  where appointment_id is not null;
create unique index business_bills_one_per_restaurant_order
  on public.business_bills (restaurant_order_id)
  where restaurant_order_id is not null;
create index business_bills_business_created_idx
  on public.business_bills (business_id, created_at desc);

create table public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.business_bills(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  amount integer not null check (amount > 0),
  method text not null check (method in ('cash', 'upi', 'card', 'other')),
  reference text,
  received_by uuid references public.profiles(id),
  received_at timestamptz not null default now()
);

create index bill_payments_bill_idx on public.bill_payments (bill_id, received_at);

alter table public.restaurant_tables enable row level security;
alter table public.restaurant_orders enable row level security;
alter table public.restaurant_order_items enable row level security;
alter table public.business_bills enable row level security;
alter table public.bill_payments enable row level security;

create policy "business members read restaurant tables"
  on public.restaurant_tables for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));
create policy "business members read restaurant orders"
  on public.restaurant_orders for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));
create policy "business members read restaurant order items"
  on public.restaurant_order_items for select to authenticated
  using (
    public.is_platform_admin()
    or exists (
      select 1 from public.restaurant_orders o
      where o.id = order_id and public.is_business_member(o.business_id)
    )
  );
create policy "business owners read bills"
  on public.business_bills for select to authenticated
  using (public.is_platform_admin() or public.is_business_owner(business_id));
create policy "business owners read bill payments"
  on public.bill_payments for select to authenticated
  using (public.is_platform_admin() or public.is_business_owner(business_id));

revoke all on public.restaurant_tables, public.restaurant_orders,
  public.restaurant_order_items, public.business_bills, public.bill_payments
  from anon, authenticated;
grant select on public.restaurant_tables, public.restaurant_orders,
  public.restaurant_order_items, public.business_bills, public.bill_payments
  to authenticated;
revoke select, update on public.staff from public, anon, authenticated;
grant select (id, business_id, name, role, active) on public.staff to authenticated;
grant update (active, commission_percent) on public.staff to authenticated;
grant select (service_price_snapshot, restaurant_table_id) on public.appointments to authenticated;

create or replace function public.create_business_staff_with_commission(
  p_business_id uuid,
  p_name text,
  p_role text,
  p_commission_percent numeric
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
  if p_commission_percent is null or p_commission_percent < 0 or p_commission_percent > 100 then
    raise exception 'Commission must be between 0 and 100 percent';
  end if;

  insert into public.staff (business_id, name, role, commission_percent)
  values (p_business_id, trim(p_name), nullif(trim(p_role), ''), p_commission_percent)
  returning id into v_staff_id;

  for v_day in 0..6 loop
    insert into public.staff_hours (staff_id, day_of_week, opens_at, closes_at, closed)
    select v_staff_id, v_day, bh.opens_at, bh.closes_at, bh.closed
    from public.business_hours bh
    where bh.business_id = p_business_id and bh.day_of_week = v_day
    on conflict (staff_id, day_of_week) do nothing;
  end loop;
  return v_staff_id;
end;
$$;

create or replace function public.list_business_staff_commission_rates(p_business_id uuid)
returns table (staff_id uuid, commission_percent numeric)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can view staff commission rates';
  end if;
  return query
    select s.id, s.commission_percent
    from public.staff s
    where s.business_id = p_business_id
    order by s.name;
end;
$$;

create or replace function public.create_business_bill_for_appointment(
  p_business_id uuid,
  p_appointment_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_appointment public.appointments%rowtype;
  v_commission_percent numeric(5, 2) := 0;
  v_bill_id uuid;
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can create a bill';
  end if;

  select * into v_appointment
  from public.appointments
  where id = p_appointment_id and business_id = p_business_id
  for update;
  if not found then raise exception 'Appointment not found'; end if;
  if v_appointment.party_size is not null then
    raise exception 'Restaurant reservations must be billed from their order';
  end if;
  if v_appointment.status <> 'completed' then
    raise exception 'Complete the appointment before creating a bill';
  end if;

  select id into v_bill_id
  from public.business_bills
  where appointment_id = p_appointment_id;
  if found then return v_bill_id; end if;

  if v_appointment.staff_id is not null then
    select commission_percent into v_commission_percent
    from public.staff
    where id = v_appointment.staff_id and business_id = p_business_id;
  end if;

  insert into public.business_bills (
    business_id, appointment_id, staff_id, subtotal, total,
    commission_percent, commission_amount, payment_status, created_by
  )
  values (
    p_business_id, p_appointment_id, v_appointment.staff_id,
    v_appointment.service_price_snapshot, v_appointment.service_price_snapshot,
    coalesce(v_commission_percent, 0),
    round(v_appointment.service_price_snapshot * coalesce(v_commission_percent, 0) / 100)::integer,
    case when v_appointment.service_price_snapshot = 0 then 'paid' else 'unpaid' end,
    auth.uid()
  )
  returning id into v_bill_id;
  return v_bill_id;
end;
$$;

create or replace function public.create_business_bill_for_restaurant_order(
  p_business_id uuid,
  p_order_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.restaurant_orders%rowtype;
  v_total integer;
  v_bill_id uuid;
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can create a bill';
  end if;

  select * into v_order
  from public.restaurant_orders
  where id = p_order_id and business_id = p_business_id
  for update;
  if not found then raise exception 'Restaurant order not found'; end if;
  if v_order.status not in ('ready', 'served') then
    raise exception 'Mark the order ready before creating a bill';
  end if;

  select id into v_bill_id
  from public.business_bills
  where restaurant_order_id = p_order_id;
  if found then return v_bill_id; end if;

  select coalesce(sum(quantity * unit_price), 0)::integer into v_total
  from public.restaurant_order_items
  where order_id = p_order_id;
  if v_total <= 0 then raise exception 'Add menu items before creating a bill'; end if;

  insert into public.business_bills (
    business_id, restaurant_order_id, subtotal, total, created_by
  )
  values (p_business_id, p_order_id, v_total, v_total, auth.uid())
  returning id into v_bill_id;
  return v_bill_id;
end;
$$;

create or replace function public.record_business_bill_payment(
  p_business_id uuid,
  p_bill_id uuid,
  p_amount integer,
  p_method text,
  p_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_bill public.business_bills%rowtype;
  v_paid integer;
  v_payment_id uuid;
  v_reservation_id uuid;
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can record a payment';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero';
  end if;
  if p_method is null or p_method not in ('cash', 'upi', 'card', 'other') then
    raise exception 'Choose a supported payment method';
  end if;

  select * into v_bill
  from public.business_bills
  where id = p_bill_id and business_id = p_business_id
  for update;
  if not found then raise exception 'Bill not found'; end if;

  select coalesce(sum(amount), 0)::integer into v_paid
  from public.bill_payments
  where bill_id = p_bill_id;
  if p_amount > v_bill.total - v_paid then
    raise exception 'Payment exceeds the remaining bill balance';
  end if;

  insert into public.bill_payments (bill_id, business_id, amount, method, reference, received_by)
  values (p_bill_id, p_business_id, p_amount, p_method, nullif(trim(p_reference), ''), auth.uid())
  returning id into v_payment_id;

  v_paid := v_paid + p_amount;
  update public.business_bills
  set payment_status = case when v_paid = total then 'paid' else 'partial' end,
      updated_at = now()
  where id = p_bill_id;

  if v_paid = v_bill.total and v_bill.restaurant_order_id is not null then
    update public.restaurant_orders
    set status = 'closed', updated_at = now()
    where id = v_bill.restaurant_order_id
    returning reservation_id into v_reservation_id;
    if v_reservation_id is not null then
      update public.appointments
      set status = 'completed', updated_at = now()
      where id = v_reservation_id and status = 'confirmed';
    end if;
  end if;

  return v_payment_id;
end;
$$;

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
      in ('restaurantcafe', 'restaurant', 'restaurants', 'cafe', 'food')
  returning id into v_table_id;
  if v_table_id is null then
    raise exception 'This business is not a restaurant or cafe';
  end if;
  return v_table_id;
end;
$$;

create or replace function public.assign_restaurant_table(
  p_business_id uuid,
  p_appointment_id uuid,
  p_table_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_appointment public.appointments%rowtype;
  v_table public.restaurant_tables%rowtype;
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can assign restaurant tables';
  end if;

  select * into v_table
  from public.restaurant_tables
  where id = p_table_id and business_id = p_business_id and active
  for update;
  if not found then raise exception 'Active table not found'; end if;

  select * into v_appointment
  from public.appointments
  where id = p_appointment_id and business_id = p_business_id
    and party_size is not null and status = 'confirmed'
  for update;
  if not found then raise exception 'Confirmed restaurant reservation not found'; end if;

  if v_table.capacity < v_appointment.party_size then
    raise exception 'This table does not have enough seats for the reservation';
  end if;

  if exists (
    select 1 from public.appointments a
    where a.business_id = p_business_id
      and a.restaurant_table_id = p_table_id
      and a.id <> p_appointment_id
      and a.status in ('pending', 'confirmed')
      and a.start_at < v_appointment.end_at
      and a.end_at > v_appointment.start_at
  ) then
    raise exception 'This table is already assigned during that reservation time';
  end if;

  if exists (
    select 1 from public.restaurant_orders o
    where o.table_id = p_table_id and o.status not in ('closed', 'cancelled')
  ) then
    raise exception 'This table currently has an open order';
  end if;

  update public.appointments
  set restaurant_table_id = p_table_id
  where id = p_appointment_id;
  return p_table_id;
end;
$$;

create or replace function public.start_restaurant_order(
  p_business_id uuid,
  p_table_id uuid,
  p_appointment_id uuid default null,
  p_customer_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_table public.restaurant_tables%rowtype;
  v_appointment public.appointments%rowtype;
  v_customer_name text;
  v_order_id uuid;
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can start a restaurant order';
  end if;

  select * into v_table
  from public.restaurant_tables
  where id = p_table_id and business_id = p_business_id and active
  for update;
  if not found then raise exception 'Active table not found'; end if;

  if p_appointment_id is not null then
    select * into v_appointment
    from public.appointments
    where id = p_appointment_id and business_id = p_business_id
      and party_size is not null and status = 'confirmed'
      and restaurant_table_id = p_table_id
    for update;
    if not found then raise exception 'Assign this table to a confirmed reservation first'; end if;
    if v_appointment.start_at > now() or v_appointment.end_at <= now() then
      raise exception 'The reservation is not active now';
    end if;
    if v_appointment.party_size > v_table.capacity then
      raise exception 'This table does not have enough seats for the reservation';
    end if;
    select c.name into v_customer_name
    from public.customers c
    where c.id = v_appointment.customer_id;
  else
    if nullif(trim(p_customer_name), '') is null then
      raise exception 'Enter a customer name for a walk-in order';
    end if;
    if exists (
      select 1 from public.appointments a
      where a.business_id = p_business_id
        and a.restaurant_table_id = p_table_id
        and a.status in ('pending', 'confirmed')
        and a.start_at <= now() and a.end_at > now()
    ) then
      raise exception 'This table is reserved at the current time';
    end if;
    v_customer_name := trim(p_customer_name);
  end if;

  if exists (
    select 1 from public.restaurant_orders o
    where o.table_id = p_table_id and o.status not in ('closed', 'cancelled')
  ) then
    raise exception 'This table already has an open order';
  end if;

  insert into public.restaurant_orders (
    business_id, table_id, reservation_id, customer_name, created_by
  )
  values (
    p_business_id, p_table_id, p_appointment_id, v_customer_name, auth.uid()
  )
  returning id into v_order_id;
  return v_order_id;
end;
$$;

create or replace function public.add_restaurant_order_item(
  p_business_id uuid,
  p_order_id uuid,
  p_service_id uuid,
  p_quantity integer
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.restaurant_orders%rowtype;
  v_service public.services%rowtype;
  v_item_id uuid;
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can edit restaurant orders';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 99 then
    raise exception 'Quantity must be between 1 and 99';
  end if;

  select * into v_order
  from public.restaurant_orders
  where id = p_order_id and business_id = p_business_id
  for update;
  if not found or v_order.status <> 'open' then
    raise exception 'Only open orders can be edited';
  end if;

  select * into v_service
  from public.services
  where id = p_service_id and business_id = p_business_id
    and active and not is_internal;
  if not found then raise exception 'Active menu item not found'; end if;

  insert into public.restaurant_order_items (order_id, service_id, quantity, unit_price)
  values (p_order_id, p_service_id, p_quantity, v_service.price)
  on conflict (order_id, service_id)
  do update set quantity = public.restaurant_order_items.quantity + excluded.quantity
  returning id into v_item_id;
  return v_item_id;
end;
$$;

create or replace function public.update_restaurant_order_status(
  p_business_id uuid,
  p_order_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.restaurant_orders%rowtype;
  v_allowed boolean := false;
begin
  if auth.uid() is null or not public.is_business_owner(p_business_id) then
    raise exception 'Only a business owner can update restaurant orders';
  end if;

  select * into v_order
  from public.restaurant_orders
  where id = p_order_id and business_id = p_business_id
  for update;
  if not found then raise exception 'Restaurant order not found'; end if;

  if p_status is null or p_status not in ('preparing', 'ready', 'served', 'cancelled') then
    raise exception 'Choose a supported order status';
  end if;
  v_allowed := (v_order.status = 'open' and p_status in ('preparing', 'cancelled'))
    or (v_order.status = 'preparing' and p_status in ('ready', 'cancelled'))
    or (v_order.status = 'ready' and p_status = 'served');
  if not v_allowed then raise exception 'This order status change is not allowed'; end if;
  if v_order.status = 'open' and p_status = 'preparing' and not exists (
    select 1 from public.restaurant_order_items where order_id = p_order_id
  ) then
    raise exception 'Add menu items before sending the order to the kitchen';
  end if;
  if p_status = 'cancelled' and exists (
    select 1 from public.business_bills where restaurant_order_id = p_order_id
  ) then
    raise exception 'A billed order cannot be cancelled';
  end if;

  update public.restaurant_orders
  set status = p_status, updated_at = now()
  where id = p_order_id;
end;
$$;

revoke all on function public.create_business_bill_for_appointment(uuid, uuid) from public, anon;
revoke all on function public.create_business_bill_for_restaurant_order(uuid, uuid) from public, anon;
revoke all on function public.record_business_bill_payment(uuid, uuid, integer, text, text) from public, anon;
revoke all on function public.create_restaurant_table(uuid, text, integer) from public, anon;
revoke all on function public.assign_restaurant_table(uuid, uuid, uuid) from public, anon;
revoke all on function public.start_restaurant_order(uuid, uuid, uuid, text) from public, anon;
revoke all on function public.add_restaurant_order_item(uuid, uuid, uuid, integer) from public, anon;
revoke all on function public.update_restaurant_order_status(uuid, uuid, text) from public, anon;
revoke all on function public.create_business_staff_with_commission(uuid, text, text, numeric) from public, anon;
revoke all on function public.list_business_staff_commission_rates(uuid) from public, anon;

grant execute on function public.create_business_bill_for_appointment(uuid, uuid) to authenticated;
grant execute on function public.create_business_bill_for_restaurant_order(uuid, uuid) to authenticated;
grant execute on function public.record_business_bill_payment(uuid, uuid, integer, text, text) to authenticated;
grant execute on function public.create_restaurant_table(uuid, text, integer) to authenticated;
grant execute on function public.assign_restaurant_table(uuid, uuid, uuid) to authenticated;
grant execute on function public.start_restaurant_order(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.add_restaurant_order_item(uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.update_restaurant_order_status(uuid, uuid, text) to authenticated;
grant execute on function public.create_business_staff_with_commission(uuid, text, text, numeric) to authenticated;
grant execute on function public.list_business_staff_commission_rates(uuid) to authenticated;
