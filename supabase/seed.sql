insert into public.plans (name, price_monthly, appointment_limit, staff_limit) values
  ('Free Trial', 0, 20, 1),
  ('Starter', 299, 100, 1),
  ('Growth', 599, 500, 5),
  ('Professional', 999, 2000, 15)
on conflict (name) do update set
  price_monthly = excluded.price_monthly,
  appointment_limit = excluded.appointment_limit,
  staff_limit = excluded.staff_limit,
  active = true;
