grant usage on schema public to anon, authenticated;

grant select on public.profiles to authenticated;
grant select, update on public.businesses to authenticated;
grant select on public.business_members to authenticated;
grant select, insert, update on public.services to authenticated;
grant select, update on public.staff to authenticated;
grant select on public.customers to authenticated;
grant select on public.appointments to authenticated;
grant select, update on public.queue_entries to authenticated;
grant select, insert, update on public.business_hours to authenticated;
grant select, insert, delete on public.business_holidays to authenticated;
grant select on public.staff_hours, public.staff_services to authenticated;
grant select on public.appointment_events, public.audit_logs to authenticated;
grant select on public.plans to anon, authenticated;
grant select on public.subscriptions, public.payments to authenticated;
grant select, insert, update on public.business_settings to authenticated;
