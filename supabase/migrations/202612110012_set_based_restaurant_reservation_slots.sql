create or replace function public.get_restaurant_reservation_slots(
  p_slug text,
  p_date date
)
returns table (starts_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with business as (
    select b.id, b.timezone
    from public.businesses b
    where b.slug = p_slug
      and b.active
      and lower(regexp_replace(coalesce(b.category, ''), '[^a-z0-9]+', '', 'g'))
        in ('restaurantcafe', 'restaurantandcafe', 'restaurant', 'restaurants', 'cafe', 'food')
  ),
  rule_set as (
    select
      b.id,
      b.timezone,
      coalesce(s.min_notice_minutes, 60) as min_notice_minutes,
      coalesce(s.max_advance_days, 90) as max_advance_days,
      coalesce(s.reservation_duration_minutes, 90) as duration_minutes,
      coalesce(h.opens_at, time '09:00') as opens_at,
      coalesce(h.closes_at, time '18:00') as closes_at,
      coalesce(h.closed, extract(dow from p_date)::smallint = 0) as closed,
      coalesce(public.is_business_member(b.id), false) as is_business_member,
      exists (
        select 1
        from public.business_holidays holiday
        where holiday.business_id = b.id
          and holiday.holiday_date = p_date
      ) as is_holiday
    from business b
    left join public.business_settings s on s.business_id = b.id
    left join public.business_hours h
      on h.business_id = b.id
      and h.day_of_week = extract(dow from p_date)::smallint
  )
  select (slot.local_start at time zone rules.timezone) as starts_at
  from rule_set rules
  cross join lateral generate_series(
    p_date + rules.opens_at,
    p_date + rules.closes_at - make_interval(mins => rules.duration_minutes),
    interval '15 minutes'
  ) as slot(local_start)
  where not rules.closed
    and not rules.is_holiday
    and p_date >= (now() at time zone rules.timezone)::date
    and p_date <= (now() at time zone rules.timezone)::date + rules.max_advance_days
    and (slot.local_start at time zone rules.timezone) > now()
    and (
      rules.is_business_member
      or (slot.local_start at time zone rules.timezone)
        >= now() + make_interval(mins => rules.min_notice_minutes)
    )
  order by slot.local_start;
$$;

grant execute on function public.get_restaurant_reservation_slots(text, date) to anon, authenticated;
