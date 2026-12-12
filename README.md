# SlotSathi

SlotSathi is a cross-platform appointment booking and business management SaaS application built with Expo Router, React Native, TypeScript, and Supabase.

## Requirements

- Node.js 20+
- Expo CLI
- A Supabase project for authentication and database features

## Setup

1. Install Node.js 20+ and run `npm install`.
2. Create a Supabase project. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` using the project's public URL and anon/publishable key. Never use a service-role key in the app.
3. Apply the migrations in order, either with the Supabase CLI (`supabase db push`) or by running each SQL file in the Supabase SQL editor:
   - `supabase/migrations/202612110001_initial_schema.sql`
   - `supabase/migrations/202612110002_live_workflows.sql`
   - `supabase/migrations/202612110003_booking_permissions_and_history.sql`
   - `supabase/migrations/202612110004_api_table_privileges.sql`
   - `supabase/migrations/202612110005_owner_availability_slots.sql`
   - `supabase/migrations/202612110006_categories_restaurant_reservations.sql`
   - `supabase/migrations/202612110007_idempotent_business_setup.sql`
   - `supabase/migrations/202612110008_restaurant_slot_hour_fallback.sql`
   - `supabase/migrations/202612110009_owner_same_day_slots.sql`
   - `supabase/migrations/202612110010_salon_billing_restaurant_pos.sql`
   - `supabase/migrations/202612110011_restaurant_and_cafe_category_alias.sql`
   - `supabase/migrations/202612110012_set_based_restaurant_reservation_slots.sql`
4. Configure Supabase Auth email settings for your testing workflow. If email confirmation is on, confirm the account before signing in.
5. Start the web app with `npm run web`.

Supabase's built-in email service has low sending limits and can temporarily reject repeated signup or confirmation attempts. Wait for the limit to reset, try signing in if the account was already created, or configure custom SMTP under Supabase Authentication settings for ongoing testing.

For a phone, run `npx expo start` and scan the QR code with Expo Go while the phone and computer are on the same network. If the network blocks local connections, try `npx expo start --tunnel`; Expo may ask you to sign in. Use the same Expo account on the CLI and Expo Go if prompted.

The app does not show fake business or booking data when Supabase is missing or unavailable; it reports configuration and query errors instead.

## Routes

- `/` — welcome
- `/(auth)/login` — sign in
- `/(auth)/register` — registration
- `/(auth)/onboarding` — create a business after sign-in
- `/(business)/(tabs)/dashboard` — owner dashboard
- `/(business)/(tabs)/appointments` — booking management, rescheduling and Salon billing
- `/(business)/billing/[appointment]` — Salon invoice and manual payment recording
- `/(business)/restaurant-pos` — Restaurant tables, table assignments, orders, kitchen status and POS
- `/(business)/services`, `/(business)/staff`, `/(business)/queue` — business operations
- `/(business)/(tabs)/settings` — profile, hours, booking policies and subscription status
- `/book/[business]` — public booking page
- `/(admin)` — platform administration

## Current workflow coverage

- Business categories include Salon & Beauty, Restaurant/Cafe, Doctor/Clinic, Spa/Wellness, Fitness, Education/Coaching, Auto Services, and Other; category selection changes offering labels and suggested entries.
- Owners can choose a business category, maintain category-specific services or a restaurant menu, configure booking rules and hours, select service availability, manage staff and walk-ins, and view reports.
- Restaurant pages show published menu items and accept table-reservation requests by party size. Requests remain pending until an owner confirms them. Owners can configure tables, assign confirmed reservations, start dine-in or walk-in orders, track kitchen status and create bills in the POS. Public online food ordering and table-capacity-aware reservation availability are not included.
- Owners can create bills for completed appointments, record manual payments by cash, UPI, card or other, configure Salon staff commission rates, and review recorded bill/payment and commission summaries. No payment gateway or automatic commission payouts are integrated.
- Customers can book from the public business page and use the private management link to cancel or reschedule. Availability and booking changes are validated in PostgreSQL.
- Admin figures and business listings are read from Supabase. Admin access must be provisioned by a trusted operator; users cannot assign themselves the admin role.
- Subscription plans/status and recorded payments are displayed, but payment checkout/renewal is not integrated. Email/WhatsApp toggles save preferences only; message delivery and staff invitations are not integrated.

## Security

Never put Supabase service-role keys or payment secrets in Expo-exposed environment variables. Review and apply migrations only to the intended Supabase project. Configure a real payment provider and notification delivery service before offering those features in production.
