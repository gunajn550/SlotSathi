import { supabase } from '@/lib/supabase';
import type { AppointmentStatus } from '@/types';

type RawAppointment = {
  id: string;
  customer_id: string | null;
  service_id: string;
  staff_id: string | null;
  restaurant_table_id: string | null;
  service_price_snapshot: number;
  reference: string;
  status: AppointmentStatus;
  start_at: string;
  end_at: string;
  party_size: number | null;
  customers: { name: string; phone: string | null } | null;
  services: { name: string } | null;
  staff: { name: string } | null;
};

export type AppointmentRecord = {
  id: string;
  customerId: string | null;
  serviceId: string;
  staffId: string | null;
  tableId: string | null;
  partySize: number | null;
  reference: string;
  status: AppointmentStatus;
  startsAt: string;
  endsAt: string;
  customerName: string;
  phone: string;
  serviceName: string;
  servicePrice: number;
  staffName: string;
};

export type StaffRecord = {
  id: string;
  name: string;
  role: string;
  active: boolean;
};

export type StaffCommissionRateRecord = {
  staffId: string;
  commissionPercent: number;
};

export type ServiceRecord = {
  id: string;
  name: string;
  category: string | null;
  price: number;
  duration_minutes: number;
  active: boolean;
  online_booking_enabled: boolean;
};

export type CustomerRecord = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  createdAt: string;
};

export type QueueRecord = {
  id: string;
  queue_number: string;
  customer_name: string;
  status: string;
  created_at: string;
};

export type PublicBusiness = {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  timezone: string;
  reservation_duration_minutes: number;
};

export type PublicService = {
  id: string;
  name: string;
  category: string | null;
  price: number;
  description: string | null;
  duration_minutes: number;
};

export type AvailableSlot = {
  starts_at: string;
  available_staff_id: string;
  available_staff_name: string;
};

export type RestaurantReservationSlot = { starts_at: string };

export type RestaurantTableRecord = {
  id: string;
  name: string;
  capacity: number;
  active: boolean;
};

export type RestaurantOrderItemRecord = {
  id: string;
  service_id: string;
  quantity: number;
  unit_price: number;
};

export type RestaurantOrderRecord = {
  id: string;
  table_id: string;
  reservation_id: string | null;
  customer_name: string;
  status: 'open' | 'preparing' | 'ready' | 'served' | 'closed' | 'cancelled';
  created_at: string;
  restaurant_order_items: RestaurantOrderItemRecord[];
};

export type BusinessBillRecord = {
  id: string;
  business_id: string;
  appointment_id: string | null;
  restaurant_order_id: string | null;
  staff_id: string | null;
  subtotal: number;
  total: number;
  commission_percent: number;
  commission_amount: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
  created_at: string;
};

export type BillPaymentRecord = {
  id: string;
  amount: number;
  method: 'cash' | 'upi' | 'card' | 'other';
  reference: string | null;
  received_at: string;
};

export type BusinessBillReportRecord = {
  id: string;
  appointment_id: string | null;
  restaurant_order_id: string | null;
  total: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
  commission_amount: number;
  staffId: string | null;
  paidAmount: number;
  created_at: string;
};

export type PublicBookingResult = {
  id: string;
  reference: string;
  management_token: string;
  starts_at: string;
  ends_at: string;
  service_name: string;
  staff_name: string;
  business_name: string;
};

export type PublicRestaurantReservationResult = {
  id: string;
  reference: string;
  management_token: string;
  starts_at: string;
  ends_at: string;
  party_size: number;
  business_name: string;
  reservation_duration_minutes: number;
};

function client() {
  if (!supabase) throw new Error('Supabase is not configured. Add the project URL and anon key to .env.');
  return supabase;
}

export async function listAppointments(businessId: string, from?: string, to?: string) {
  let request = client()
    .from('appointments')
    .select('id, customer_id, service_id, staff_id, restaurant_table_id, service_price_snapshot, reference, status, start_at, end_at, party_size, customers(name, phone), services(name), staff(name)')
    .eq('business_id', businessId)
    .order('start_at', { ascending: true });
  if (from) request = request.gte('start_at', from);
  if (to) request = request.lt('start_at', to);
  const { data, error } = await request;
  if (error) throw error;
  return ((data ?? []) as unknown as RawAppointment[]).map((appointment): AppointmentRecord => ({
    id: appointment.id,
    customerId: appointment.customer_id,
    serviceId: appointment.service_id,
    staffId: appointment.staff_id,
    tableId: appointment.restaurant_table_id,
    partySize: appointment.party_size,
    reference: appointment.reference,
    status: appointment.status,
    startsAt: appointment.start_at,
    endsAt: appointment.end_at,
    customerName: appointment.customers?.name ?? 'Customer',
    phone: appointment.customers?.phone ?? '',
    serviceName: appointment.services?.name ?? 'Service',
    servicePrice: appointment.service_price_snapshot,
    staffName: appointment.staff?.name ?? 'Unassigned',
  }));
}

export async function listServices(businessId: string) {
  const { data, error } = await client()
    .from('services')
    .select('id, name, category, price, duration_minutes, active, online_booking_enabled')
    .eq('business_id', businessId)
    .eq('is_internal', false)
    .order('name');
  if (error) throw error;
  return (data ?? []) as ServiceRecord[];
}

export async function saveService(input: {
  id?: string;
  businessId: string;
  name: string;
  category: string;
  price: number;
  duration: number;
  active: boolean;
  onlineBooking: boolean;
}) {
  const values = {
    business_id: input.businessId,
    name: input.name.trim(),
    category: input.category.trim() || null,
    price: input.price,
    duration_minutes: input.duration,
    active: input.active,
    online_booking_enabled: input.onlineBooking,
  };
  const request = input.id
    ? client().from('services').update(values).eq('id', input.id).eq('business_id', input.businessId)
    : client().from('services').insert(values);
  const { error } = await request;
  if (error) throw error;
}

export async function listStaff(businessId: string) {
  const { data, error } = await client()
    .from('staff')
    .select('id, name, role, active')
    .eq('business_id', businessId)
    .order('name');
  if (error) throw error;
  return (data ?? []).map((member) => ({
    id: member.id,
    name: member.name,
    role: member.role ?? '',
    active: member.active,
  }));
}

export async function listStaffCommissionRates(businessId: string) {
  const { data, error } = await client().rpc('list_business_staff_commission_rates', {
    p_business_id: businessId,
  });
  if (error) throw error;
  return ((data ?? []) as Array<{ staff_id: string; commission_percent: number }>).map((rate) => ({
    staffId: rate.staff_id,
    commissionPercent: Number(rate.commission_percent),
  })) as StaffCommissionRateRecord[];
}

export async function createStaff(input: { businessId: string; name: string; role: string; commissionPercent?: number }) {
  const { error } = await client().rpc('create_business_staff_with_commission', {
    p_business_id: input.businessId,
    p_name: input.name.trim(),
    p_role: input.role.trim() || null,
    p_commission_percent: input.commissionPercent ?? 0,
  });
  if (error) throw error;
}

export async function setStaffCommissionPercent(input: { businessId: string; staffId: string; commissionPercent: number }) {
  const { error } = await client()
    .from('staff')
    .update({ commission_percent: input.commissionPercent })
    .eq('id', input.staffId)
    .eq('business_id', input.businessId);
  if (error) throw error;
}

export async function setStaffActive(input: { businessId: string; staffId: string; active: boolean }) {
  const { error } = await client()
    .from('staff')
    .update({ active: input.active })
    .eq('id', input.staffId)
    .eq('business_id', input.businessId);
  if (error) throw error;
}

export async function listCustomers(businessId: string, search: string) {
  let request = client()
    .from('customers')
    .select('id, name, phone, email, created_at')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
    .limit(100);
  const term = search.trim();
  if (term) request = request.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
  const { data, error } = await request;
  if (error) throw error;
  return (data ?? []).map((customer): CustomerRecord => ({
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    createdAt: customer.created_at,
  }));
}

export async function listQueue(businessId: string) {
  const { data, error } = await client()
    .from('queue_entries')
    .select('id, queue_number, customer_name, status, created_at')
    .eq('business_id', businessId)
    .in('status', ['waiting', 'serving'])
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as QueueRecord[];
}

export async function addWalkIn(input: { businessId: string; customerName: string }) {
  const { error } = await client().rpc('add_walk_in', {
    p_business_id: input.businessId,
    p_customer_name: input.customerName.trim(),
  });
  if (error) throw error;
}

export async function updateQueueEntry(input: { businessId: string; id: string; status: string }) {
  const { error } = await client()
    .from('queue_entries')
    .update({ status: input.status })
    .eq('id', input.id)
    .eq('business_id', input.businessId);
  if (error) throw error;
}

export async function updateAppointmentStatus(input: {
  businessId: string;
  id: string;
  status: AppointmentStatus;
}) {
  const { error } = await client().rpc('update_business_appointment_status', {
    p_business_id: input.businessId,
    p_appointment_id: input.id,
    p_status: input.status,
  });
  if (error) throw error;
}

export async function createManualAppointment(input: {
  businessId: string;
  customerName: string;
  phone: string;
  serviceId: string;
  staffId: string;
  startsAt: string;
}) {
  const { data, error } = await client().rpc('create_business_appointment', {
    p_business_id: input.businessId,
    p_customer_name: input.customerName.trim(),
    p_phone: input.phone.trim() || null,
    p_service_id: input.serviceId,
    p_staff_id: input.staffId,
    p_starts_at: input.startsAt,
  });
  if (error) throw error;
  return data as string;
}

export async function rescheduleBusinessAppointment(input: {
  businessId: string;
  appointmentId: string;
  staffId: string;
  startsAt: string;
}) {
  const { data, error } = await client().rpc('reschedule_business_appointment', {
    p_business_id: input.businessId,
    p_appointment_id: input.appointmentId,
    p_staff_id: input.staffId,
    p_starts_at: input.startsAt,
  });
  if (error) throw error;
  return data as string;
}

export async function getPublicBookingPage(slug: string) {
  const { data, error } = await client().rpc('get_public_booking_page', { p_slug: slug });
  if (error) throw error;
  if (!data) throw new Error('This booking page is unavailable.');
  return data as { business: PublicBusiness; services: PublicService[] };
}

export async function getAvailableSlots(slug: string, serviceId: string, date: string) {
  const { data, error } = await client().rpc('get_available_slots', {
    p_slug: slug,
    p_service_id: serviceId,
    p_date: date,
  });
  if (error) throw error;
  return (data ?? []) as AvailableSlot[];
}

export async function getRestaurantReservationSlots(slug: string, date: string) {
  const { data, error } = await client().rpc('get_restaurant_reservation_slots', {
    p_slug: slug,
    p_date: date,
  });
  if (error) throw error;
  return (data ?? []) as RestaurantReservationSlot[];
}

export async function listRestaurantTables(businessId: string) {
  const { data, error } = await client()
    .from('restaurant_tables')
    .select('id, name, capacity, active')
    .eq('business_id', businessId)
    .order('name');
  if (error) throw error;
  return (data ?? []) as RestaurantTableRecord[];
}

export async function createRestaurantTable(input: { businessId: string; name: string; capacity: number }) {
  const { data, error } = await client().rpc('create_restaurant_table', {
    p_business_id: input.businessId,
    p_name: input.name.trim(),
    p_capacity: input.capacity,
  });
  if (error) throw error;
  return data as string;
}

export async function assignRestaurantTable(input: { businessId: string; appointmentId: string; tableId: string }) {
  const { data, error } = await client().rpc('assign_restaurant_table', {
    p_business_id: input.businessId,
    p_appointment_id: input.appointmentId,
    p_table_id: input.tableId,
  });
  if (error) throw error;
  return data as string;
}

export async function listRestaurantOrders(businessId: string) {
  const { data, error } = await client()
    .from('restaurant_orders')
    .select('id, table_id, reservation_id, customer_name, status, created_at, restaurant_order_items(id, service_id, quantity, unit_price)')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as RestaurantOrderRecord[];
}

export async function startRestaurantOrder(input: {
  businessId: string;
  tableId: string;
  appointmentId?: string;
  customerName?: string;
}) {
  const { data, error } = await client().rpc('start_restaurant_order', {
    p_business_id: input.businessId,
    p_table_id: input.tableId,
    p_appointment_id: input.appointmentId ?? null,
    p_customer_name: input.customerName?.trim() || null,
  });
  if (error) throw error;
  return data as string;
}

export async function addRestaurantOrderItem(input: {
  businessId: string;
  orderId: string;
  serviceId: string;
  quantity: number;
}) {
  const { data, error } = await client().rpc('add_restaurant_order_item', {
    p_business_id: input.businessId,
    p_order_id: input.orderId,
    p_service_id: input.serviceId,
    p_quantity: input.quantity,
  });
  if (error) throw error;
  return data as string;
}

export async function updateRestaurantOrderStatus(input: {
  businessId: string;
  orderId: string;
  status: 'preparing' | 'ready' | 'served' | 'cancelled';
}) {
  const { error } = await client().rpc('update_restaurant_order_status', {
    p_business_id: input.businessId,
    p_order_id: input.orderId,
    p_status: input.status,
  });
  if (error) throw error;
}

export async function createAppointmentBill(input: { businessId: string; appointmentId: string }) {
  const { data, error } = await client().rpc('create_business_bill_for_appointment', {
    p_business_id: input.businessId,
    p_appointment_id: input.appointmentId,
  });
  if (error) throw error;
  return data as string;
}

export async function createRestaurantOrderBill(input: { businessId: string; orderId: string }) {
  const { data, error } = await client().rpc('create_business_bill_for_restaurant_order', {
    p_business_id: input.businessId,
    p_order_id: input.orderId,
  });
  if (error) throw error;
  return data as string;
}

export async function getBusinessBill(input: { businessId: string; appointmentId?: string; orderId?: string }) {
  let request = client()
    .from('business_bills')
    .select('id, business_id, appointment_id, restaurant_order_id, staff_id, subtotal, total, commission_percent, commission_amount, payment_status, created_at')
    .eq('business_id', input.businessId);
  if (input.appointmentId) request = request.eq('appointment_id', input.appointmentId);
  if (input.orderId) request = request.eq('restaurant_order_id', input.orderId);
  const { data, error } = await request.maybeSingle();
  if (error) throw error;
  return data as BusinessBillRecord | null;
}

export async function listBillPayments(businessId: string, billId: string) {
  const { data, error } = await client()
    .from('bill_payments')
    .select('id, amount, method, reference, received_at')
    .eq('business_id', businessId)
    .eq('bill_id', billId)
    .order('received_at');
  if (error) throw error;
  return (data ?? []) as BillPaymentRecord[];
}

export async function recordBillPayment(input: {
  businessId: string;
  billId: string;
  amount: number;
  method: 'cash' | 'upi' | 'card' | 'other';
  reference?: string;
}) {
  const { data, error } = await client().rpc('record_business_bill_payment', {
    p_business_id: input.businessId,
    p_bill_id: input.billId,
    p_amount: input.amount,
    p_method: input.method,
    p_reference: input.reference?.trim() || null,
  });
  if (error) throw error;
  return data as string;
}

export async function listBusinessBillReport(businessId: string, from: string, to: string) {
  const { data, error } = await client()
    .from('business_bills')
    .select('id, appointment_id, restaurant_order_id, staff_id, total, payment_status, commission_amount, created_at, bill_payments(amount)')
    .eq('business_id', businessId)
    .gte('created_at', from)
    .lt('created_at', to)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((bill) => ({
    id: bill.id,
    appointment_id: bill.appointment_id,
    restaurant_order_id: bill.restaurant_order_id,
    total: bill.total,
    payment_status: bill.payment_status,
    commission_amount: bill.commission_amount,
    staffId: bill.staff_id,
    paidAmount: bill.bill_payments.reduce((total, payment) => total + payment.amount, 0),
    created_at: bill.created_at,
  })) as BusinessBillReportRecord[];
}

export async function createPublicRestaurantReservation(input: {
  slug: string;
  startsAt: string;
  partySize: number;
  customerName: string;
  phone: string;
  email: string;
}) {
  const { data, error } = await client().rpc('create_public_restaurant_reservation', {
    p_slug: input.slug,
    p_starts_at: input.startsAt,
    p_party_size: input.partySize,
    p_customer_name: input.customerName.trim(),
    p_phone: input.phone.trim(),
    p_email: input.email.trim() || null,
  });
  if (error) throw error;
  return data as PublicRestaurantReservationResult;
}

export async function createBusinessRestaurantReservation(input: {
  businessId: string;
  startsAt: string;
  partySize: number;
  customerName: string;
  phone: string;
}) {
  const { data, error } = await client().rpc('create_business_restaurant_reservation', {
    p_business_id: input.businessId,
    p_starts_at: input.startsAt,
    p_party_size: input.partySize,
    p_customer_name: input.customerName.trim(),
    p_phone: input.phone.trim() || null,
  });
  if (error) throw error;
  return data as string;
}

export async function createPublicBooking(input: {
  slug: string;
  serviceId: string;
  staffId: string;
  startsAt: string;
  customerName: string;
  phone: string;
  email: string;
}) {
  const { data, error } = await client().rpc('create_public_booking', {
    p_slug: input.slug,
    p_service_id: input.serviceId,
    p_staff_id: input.staffId,
    p_starts_at: input.startsAt,
    p_customer_name: input.customerName.trim(),
    p_phone: input.phone.trim(),
    p_email: input.email.trim() || null,
  });
  if (error) throw error;
  return data as PublicBookingResult;
}

export async function getPublicAppointment(token: string) {
  const { data, error } = await client().rpc('get_public_booking', { p_token: token });
  if (error) throw error;
  if (!data) throw new Error('Booking not found.');
  return data as {
    reference: string;
    status: AppointmentStatus;
    starts_at: string;
    ends_at: string;
    party_size: number | null;
    business_name: string;
    business_slug: string;
    timezone: string;
    service_id: string;
    service_name: string;
    staff_name: string | null;
    customer_name: string | null;
  };
}

export async function reschedulePublicAppointment(input: { token: string; staffId: string; startsAt: string }) {
  const { data, error } = await client().rpc('reschedule_public_booking', {
    p_token: input.token,
    p_staff_id: input.staffId,
    p_starts_at: input.startsAt,
  });
  if (error) throw error;
  return data as { id: string; reference: string; management_token: string; starts_at: string };
}

export async function cancelPublicAppointment(token: string) {
  const { error } = await client().rpc('cancel_public_booking', { p_token: token });
  if (error) throw error;
}
