create extension if not exists "pgcrypto";

create type public.app_role as enum ('admin', 'owner', 'staff', 'customer');
create type public.appointment_status as enum ('pending', 'confirmed', 'completed', 'cancelled', 'no_show');
create type public.subscription_status as enum ('trial', 'active', 'past_due', 'cancelled', 'expired');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  role public.app_role not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  name text not null,
  slug text not null unique,
  category text not null,
  description text,
  phone text,
  email text,
  address text,
  city text,
  state text,
  pin_code text,
  timezone text not null default 'Asia/Kolkata',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null,
  active boolean not null default true,
  unique(business_id, profile_id)
);

create table public.business_hours (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  opens_at time not null,
  closes_at time not null,
  closed boolean not null default false,
  unique(business_id, day_of_week)
);

create table public.business_holidays (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  holiday_date date not null,
  name text,
  unique(business_id, holiday_date)
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  description text,
  category text,
  price integer not null check (price >= 0),
  duration_minutes integer not null check (duration_minutes > 0),
  active boolean not null default true,
  online_booking_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  profile_id uuid references public.profiles(id),
  name text not null,
  role text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.staff_services (
  staff_id uuid not null references public.staff(id) on delete cascade,
  service_id uuid not null references public.services(id) on delete cascade,
  primary key (staff_id, service_id)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now()
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid references public.customers(id),
  service_id uuid not null references public.services(id),
  staff_id uuid references public.staff(id),
  start_at timestamptz not null,
  end_at timestamptz not null,
  status public.appointment_status not null default 'pending',
  reference text not null unique,
  management_token text not null unique default encode(gen_random_bytes(24), 'base64'),
  internal_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at)
);

create index appointments_business_time_idx on public.appointments(business_id, start_at, end_at);
create index appointments_staff_time_idx on public.appointments(staff_id, start_at, end_at);

create table public.appointment_events (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  previous_status public.appointment_status,
  new_status public.appointment_status not null,
  note text,
  created_at timestamptz not null default now()
);

create table public.queue_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  queue_number text not null,
  customer_name text not null,
  status text not null default 'waiting',
  created_at timestamptz not null default now()
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  price_monthly integer not null,
  appointment_limit integer,
  staff_limit integer,
  active boolean not null default true
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  plan_id uuid references public.plans(id),
  status public.subscription_status not null default 'trial',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  provider_payment_id text,
  provider_order_id text,
  amount integer not null,
  currency text not null default 'INR',
  status text not null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id),
  actor_id uuid references public.profiles(id),
  action text not null,
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.is_platform_admin()
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_business_member(target uuid)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.business_members
    where business_id = target and profile_id = auth.uid() and active
  );
$$;

alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.services enable row level security;
alter table public.staff enable row level security;
alter table public.customers enable row level security;
alter table public.appointments enable row level security;
alter table public.queue_entries enable row level security;

create policy "users read own profile" on public.profiles for select using (id = auth.uid() or is_platform_admin());
create policy "users update own profile" on public.profiles for update using (id = auth.uid());
create policy "business members read business" on public.businesses for select using (is_platform_admin() or is_business_member(id) or owner_id = auth.uid());
create policy "owners update business" on public.businesses for update using (owner_id = auth.uid());
create policy "members read memberships" on public.business_members for select using (is_platform_admin() or is_business_member(business_id));
create policy "members read services" on public.services for select using (is_platform_admin() or is_business_member(business_id));
create policy "members read staff" on public.staff for select using (is_platform_admin() or is_business_member(business_id));
create policy "members manage customers" on public.customers for all using (is_platform_admin() or is_business_member(business_id));
create policy "members manage appointments" on public.appointments for all using (is_platform_admin() or is_business_member(business_id));
create policy "members manage queue" on public.queue_entries for all using (is_platform_admin() or is_business_member(business_id));
