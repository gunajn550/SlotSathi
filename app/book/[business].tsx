import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, Clock3 } from 'lucide-react-native';
import { Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import {
  createPublicBooking,
  createPublicRestaurantReservation,
  getAvailableSlots,
  getPublicBookingPage,
  getRestaurantReservationSlots,
  type AvailableSlot,
  type PublicBusiness,
  type PublicService,
  type PublicRestaurantReservationResult,
} from '@/lib/business-data';
import { formatBusinessDate, formatBusinessTime, localDateKey } from '@/utils/date';
import { addDaysToDateKey, getBusinessCategory, getCategoryCopy } from '@/utils/business-category';

export default function PublicBookingScreen() {
  const { business } = useLocalSearchParams<{ business: string }>();
  const slug = String(business ?? '');
  const { width } = useWindowDimensions();
  const compact = width < 760;
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [selectedDate, setSelectedDate] = useState(localDateKey(new Date(), 'Asia/Kolkata'));
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [booking, setBooking] = useState<Awaited<ReturnType<typeof createPublicBooking>> | null>(null);

  const pageQuery = useQuery({
    queryKey: ['public-booking-page', slug],
    queryFn: () => getPublicBookingPage(slug),
    enabled: Boolean(slug),
  });
  const page = pageQuery.data;
  const timezone = page?.business.timezone ?? 'Asia/Kolkata';
  const isRestaurant = getBusinessCategory(page?.business.category) === 'Restaurant/Cafe';
  const categoryCopy = getCategoryCopy(page?.business.category);

  useEffect(() => {
    if (page && !selectedServiceId && page.services.length) setSelectedServiceId(page.services[0].id);
    if (page) setSelectedDate(localDateKey(new Date(), page.business.timezone));
  }, [page, selectedServiceId]);

  const dates = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() + index);
    return localDateKey(date, timezone);
  }), [timezone]);

  const slotsQuery = useQuery({
    queryKey: ['public-available-slots', slug, selectedServiceId, selectedDate],
    queryFn: () => getAvailableSlots(slug, selectedServiceId, selectedDate),
    enabled: Boolean(!isRestaurant && slug && selectedServiceId && selectedDate && !booking),
  });
  const createMutation = useMutation({
    mutationFn: () => {
      if (!selectedSlot) throw new Error('Choose an available time first.');
      if (!customerName.trim() || !phone.trim()) throw new Error('Enter your name and phone number to continue.');
      return createPublicBooking({
        slug,
        serviceId: selectedServiceId,
        staffId: selectedSlot.available_staff_id,
        startsAt: selectedSlot.starts_at,
        customerName,
        phone,
        email,
      });
    },
    onSuccess: (result) => {
      setBooking(result);
      setMessage('');
    },
    onError: (error) => setMessage(error.message),
  });

  const selectedService = page?.services.find((service) => service.id === selectedServiceId);

  if (pageQuery.isPending) return <View style={styles.center}><ActivityIndicator color={colors.green} size="large" /></View>;
  if (pageQuery.error || !page) {
    return <View style={styles.center}><Text style={styles.loadError}>{pageQuery.error?.message ?? 'This booking page is unavailable.'}</Text></View>;
  }

  if (isRestaurant) return <RestaurantBookingPage page={page} />;

  if (booking) {
    return (
      <View style={styles.confirmPage}>
        <Card style={styles.confirmCard}>
          <CheckCircle2 size={54} color={colors.green} />
          <Text style={styles.confirmTitle}>You're booked!</Text>
          <Text style={styles.confirmText}>Booking reference {booking.reference}</Text>
          <Text style={styles.confirmDetail}>{formatBusinessDate(booking.starts_at, timezone, { weekday: 'long', month: 'long', day: 'numeric' })} · {formatBusinessTime(booking.starts_at, timezone)}</Text>
          <Text style={styles.confirmDetail}>{booking.service_name} with {booking.staff_name}</Text>
          <View style={styles.tokenBox}>
            <Text style={styles.tokenLabel}>Keep this secure booking link to manage your appointment:</Text>
            <Text selectable style={styles.token}>{`/book/manage/${booking.management_token}`}</Text>
          </View>
          <Button label="Book another appointment" variant="secondary" onPress={() => setBooking(null)} style={styles.confirmAction} />
        </Card>
      </View>
    );
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={[styles.content, compact && styles.contentCompact]} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <View style={styles.logo}><Text style={styles.logoText}>{page.business.name.charAt(0).toUpperCase()}</Text></View>
        <View style={styles.businessInfo}>
          <Text style={styles.businessName} numberOfLines={1}>{page.business.name}</Text>
          <Text style={styles.location}>{[page.business.city, page.business.state].filter(Boolean).join(', ') || page.business.category}</Text>
        </View>
      </View>
      {!!page.business.description && <Text style={styles.description}>{page.business.description}</Text>}

      <View style={[styles.layout, compact && styles.layoutCompact]}>
        <View style={styles.services}>
          <Text style={styles.stepTitle}>1. Choose a {categoryCopy.collectionSingular}</Text>
          {page.services.length === 0 ? <Text style={styles.empty}>This business has no online-bookable services yet.</Text> :
            page.services.map((service) => (
              <Pressable key={service.id} onPress={() => { setSelectedServiceId(service.id); setSelectedSlot(null); }}>
                <Card style={[styles.serviceCard, selectedServiceId === service.id && styles.serviceActive]}>
                  <Text style={styles.serviceName}>{service.name}</Text>
                  <Text style={styles.serviceDetail}>{service.duration_minutes} min · ₹{service.price}</Text>
                  {!!service.description && <Text style={styles.serviceDetail}>{service.description}</Text>}
                </Card>
              </Pressable>
            ))}

          <Text style={styles.stepTitle}>2. Choose a date</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>
            {dates.map((date) => {
              const isSelected = selectedDate === date;
              return (
                <Pressable key={date} onPress={() => { setSelectedDate(date); setSelectedSlot(null); }}>
                  <View style={[styles.date, isSelected && styles.dateActive]}>
                    <Text style={[styles.day, isSelected && styles.dateTextActive]}>{new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}</Text>
                    <Text style={[styles.dateNumber, isSelected && styles.dateTextActive]}>{new Intl.DateTimeFormat('en', { day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={styles.stepTitle}>3. Choose an available time</Text>
          {slotsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.slotLoader} /> :
            slotsQuery.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load availability: {slotsQuery.error.message}</Text> :
              slotsQuery.data?.length ? (
                <View style={styles.times}>
                  {slotsQuery.data.map((slot) => {
                    const isSelected = selectedSlot?.starts_at === slot.starts_at && selectedSlot.available_staff_id === slot.available_staff_id;
                    return (
                      <Pressable key={`${slot.starts_at}-${slot.available_staff_id}`} onPress={() => setSelectedSlot(slot)}>
                        <View style={[styles.time, isSelected && styles.timeActive]}>
                          <Clock3 size={14} color={isSelected ? '#fff' : colors.muted} />
                          <Text style={[styles.timeText, isSelected && styles.timeTextActive]}>{formatBusinessTime(slot.starts_at, timezone)}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ) : <Text style={styles.empty}>No available times on this date. Try another day.</Text>}
        </View>

        <Card style={styles.summary}>
          <Text style={styles.summaryTitle}>4. Your details</Text>
          <View style={styles.summaryRow}>
            <CalendarDays size={18} color={colors.green} />
            <View style={styles.summaryInfo}>
              <Text style={styles.summaryLabel}>Selected appointment</Text>
              <Text style={styles.summaryValue}>
                {selectedSlot
                  ? `${formatBusinessDate(selectedSlot.starts_at, timezone)} · ${formatBusinessTime(selectedSlot.starts_at, timezone)}`
                  : 'Choose an available time'}
              </Text>
              {selectedSlot && <Text style={styles.summaryLabel}>with {selectedSlot.available_staff_name}</Text>}
              {selectedService && <Text style={styles.summaryLabel}>{selectedService.name} · ₹{selectedService.price}</Text>}
            </View>
          </View>
          <Field label="Your name" value={customerName} onChangeText={setCustomerName} placeholder="Full name" autoComplete="name" />
          <Field label="Phone number" value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" autoComplete="tel" />
          <Field label="Email (optional)" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoComplete="email" />
          {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
          <View style={styles.confirmButton}><Button label={createMutation.isPending ? 'Booking…' : 'Confirm booking'} onPress={() => createMutation.mutate()} /></View>
          <Text style={styles.privacy}>Your contact details are only shared with this business for the appointment.</Text>
        </Card>
      </View>
    </ScrollView>
  );
}

function RestaurantBookingPage(props: { page: { business: PublicBusiness; services: PublicService[] } }) {
  const { business, services } = props.page;
  const timezone = business.timezone;
  const today = localDateKey(new Date(), timezone);
  const dates = useMemo(() => Array.from({ length: 7 }, (_, index) => addDaysToDateKey(today, index)), [today]);
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedTime, setSelectedTime] = useState('');
  const [partySize, setPartySize] = useState('2');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [reservation, setReservation] = useState<PublicRestaurantReservationResult | null>(null);
  const slotsQuery = useQuery({
    queryKey: ['public-restaurant-reservation-slots', business.slug, selectedDate],
    queryFn: () => getRestaurantReservationSlots(business.slug, selectedDate),
  });
  const createMutation = useMutation({
    mutationFn: () => {
      const count = Number(partySize);
      if (!Number.isInteger(count) || count < 1 || count > 30) throw new Error('Party size must be between 1 and 30.');
      if (!customerName.trim() || !phone.trim()) throw new Error('Enter your name and phone number to continue.');
      if (!selectedTime) throw new Error('Choose a reservation time.');
      return createPublicRestaurantReservation({
        slug: business.slug,
        startsAt: selectedTime,
        partySize: count,
        customerName,
        phone,
        email,
      });
    },
    onSuccess: (result) => {
      setReservation(result);
      setMessage('');
    },
    onError: (error) => setMessage(error.message),
  });
  const menuSections = useMemo(() => {
    const groups = new Map<string, PublicService[]>();
    for (const item of services) {
      const section = item.category?.trim() || 'Menu';
      groups.set(section, [...(groups.get(section) ?? []), item]);
    }
    return Array.from(groups.entries());
  }, [services]);

  if (reservation) {
    return (
      <View style={styles.confirmPage}>
        <Card style={styles.confirmCard}>
          <CheckCircle2 size={54} color={colors.green} />
          <Text style={styles.confirmTitle}>Reservation request sent</Text>
          <Text style={styles.confirmText}>Reference {reservation.reference}</Text>
          <Text style={styles.confirmDetail}>{formatBusinessDate(reservation.starts_at, timezone, { weekday: 'long', month: 'long', day: 'numeric' })} · {formatBusinessTime(reservation.starts_at, timezone)}</Text>
          <Text style={styles.confirmDetail}>{reservation.party_size} guests · {reservation.reservation_duration_minutes} minutes</Text>
          <Text style={styles.confirmText}>The restaurant will review and confirm your request.</Text>
          <View style={styles.tokenBox}>
            <Text style={styles.tokenLabel}>Use this secure link to manage your request:</Text>
            <Text selectable style={styles.token}>{`/book/manage/${reservation.management_token}`}</Text>
          </View>
          <Button label="Make another request" variant="secondary" onPress={() => setReservation(null)} style={styles.confirmAction} />
        </Card>
      </View>
    );
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={[styles.content, styles.restaurantContent]} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <View style={styles.logo}><Text style={styles.logoText}>{business.name.charAt(0).toUpperCase()}</Text></View>
        <View style={styles.businessInfo}>
          <Text style={styles.businessName} numberOfLines={1}>{business.name}</Text>
          <Text style={styles.location}>{[business.city, business.state].filter(Boolean).join(', ') || 'Restaurant/Cafe'}</Text>
        </View>
      </View>
      {!!business.description && <Text style={styles.description}>{business.description}</Text>}

      <View style={styles.menuSection}>
        <Text style={styles.restaurantHeading}>Menu</Text>
        {!menuSections.length ? <Text style={styles.empty}>The restaurant has not published menu items yet.</Text> :
          menuSections.map(([section, items]) => (
            <View key={section}>
              <Text style={styles.menuCategory}>{section}</Text>
              {items.map((item) => (
                <Card key={item.id} style={styles.menuItem}>
                  <View style={styles.menuItemHeader}>
                    <Text style={styles.serviceName}>{item.name}</Text>
                    <Text style={styles.menuPrice}>₹{item.price}</Text>
                  </View>
                  {!!item.description && <Text style={styles.serviceDetail}>{item.description}</Text>}
                </Card>
              ))}
            </View>
          ))}
      </View>

      <Card style={styles.restaurantForm}>
        <Text style={styles.restaurantHeading}>Request a table reservation</Text>
        <Text style={styles.serviceDetail}>{business.reservation_duration_minutes} minute reservation · The restaurant will confirm your request.</Text>
        <Field label="Your name" value={customerName} onChangeText={setCustomerName} placeholder="Full name" autoComplete="name" />
        <Field label="Phone number" value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" autoComplete="tel" />
        <Field label="Email (optional)" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoComplete="email" />
        <Field label="Party size" value={partySize} onChangeText={setPartySize} placeholder="2" keyboardType="numeric" />

        <Text style={styles.stepTitle}>Choose a date</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>
          {dates.map((date) => {
            const active = selectedDate === date;
            return (
              <Pressable key={date} onPress={() => { setSelectedDate(date); setSelectedTime(''); }}>
                <View style={[styles.date, active && styles.dateActive]}>
                  <Text style={[styles.day, active && styles.dateTextActive]}>{new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}</Text>
                  <Text style={[styles.dateNumber, active && styles.dateTextActive]}>{new Intl.DateTimeFormat('en', { day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text style={styles.stepTitle}>Choose a requested time</Text>
        {slotsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.slotLoader} /> :
          slotsQuery.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load reservation times: {slotsQuery.error.message}</Text> :
            slotsQuery.data?.length ? (
              <View style={styles.times}>
                {slotsQuery.data.map((slot) => {
                  const active = selectedTime === slot.starts_at;
                  return (
                    <Pressable key={slot.starts_at} onPress={() => setSelectedTime(slot.starts_at)} accessibilityRole="button" accessibilityState={{ selected: active }}>
                      <View style={[styles.time, active && styles.timeActive]}>
                        <Clock3 size={14} color={active ? '#fff' : colors.muted} />
                        <Text style={[styles.timeText, active && styles.timeTextActive]}>{formatBusinessTime(slot.starts_at, timezone)}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : <Text style={styles.empty}>No reservation times on this date. Try another day.</Text>}

        {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
        <View style={styles.confirmButton}><Button label={createMutation.isPending ? 'Sending request…' : 'Request reservation'} onPress={() => createMutation.mutate()} /></View>
        <Text style={styles.privacy}>Your contact details are shared with this restaurant to manage the reservation request.</Text>
      </Card>
    </ScrollView>
  );
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; keyboardType?: 'default' | 'phone-pad' | 'email-address' | 'numeric'; autoComplete?: 'name' | 'tel' | 'email' }) {
  return (
    <View>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder}
        style={styles.input}
        keyboardType={props.keyboardType ?? 'default'}
        autoComplete={props.autoComplete}
        autoCapitalize={props.keyboardType === 'email-address' ? 'none' : 'words'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { maxWidth: 1100, width: '100%', alignSelf: 'center', padding: 28 },
  contentCompact: { padding: 16 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  logo: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  logoText: { color: '#fff', fontSize: 21, fontWeight: '800' },
  businessInfo: { flex: 1, minWidth: 0 },
  businessName: { color: colors.text, fontSize: 21, fontWeight: '800' },
  location: { color: colors.muted, marginTop: 3 },
  description: { color: colors.muted, marginBottom: 14, lineHeight: 21 },
  layout: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  layoutCompact: { flexDirection: 'column', gap: 20 },
  services: { flex: 1.2, width: '100%', minWidth: 0 },
  stepTitle: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 8, marginBottom: 12 },
  serviceCard: { marginBottom: 9, borderRadius: 12 },
  serviceActive: { borderColor: colors.green, borderWidth: 2 },
  serviceName: { color: colors.text, fontWeight: '800' },
  serviceDetail: { color: colors.muted, marginTop: 5, fontSize: 13 },
  dateRow: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  date: { width: 58, height: 68, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  dateActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  day: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  dateNumber: { color: colors.text, fontSize: 18, fontWeight: '800', marginTop: 4 },
  dateTextActive: { color: '#fff' },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: { height: 42, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12 },
  timeActive: { backgroundColor: colors.green, borderColor: colors.green },
  timeText: { color: colors.text, fontWeight: '700', fontSize: 12 },
  timeTextActive: { color: '#fff' },
  summary: { flex: 0.8, alignSelf: 'stretch', minWidth: 0 },
  summaryTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 12 },
  summaryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 14 },
  summaryInfo: { flex: 1 },
  summaryLabel: { color: colors.muted, fontSize: 12, marginTop: 3 },
  summaryValue: { color: colors.text, fontWeight: '700', marginTop: 3 },
  restaurantContent: { maxWidth: 760 },
  menuSection: { marginBottom: 22 },
  restaurantHeading: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: 12 },
  menuCategory: { color: colors.green, fontWeight: '800', fontSize: 15, marginTop: 12, marginBottom: 8 },
  menuItem: { marginBottom: 8, paddingVertical: 12 },
  menuItemHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  menuPrice: { color: colors.text, fontWeight: '800' },
  restaurantForm: { gap: 3 },
  label: { color: colors.text, fontWeight: '700', marginTop: 14, marginBottom: 7, fontSize: 13 },
  input: { height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  confirmButton: { marginTop: 20 },
  privacy: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 12 },
  empty: { color: colors.muted, paddingVertical: 12, lineHeight: 20 },
  error: { color: colors.error, marginTop: 12, lineHeight: 20 },
  slotLoader: { padding: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background },
  loadError: { color: colors.error, textAlign: 'center' },
  confirmPage: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 24 },
  confirmCard: { width: '100%', maxWidth: 460, alignItems: 'center', padding: 28 },
  confirmTitle: { color: colors.text, fontSize: 27, fontWeight: '800', marginTop: 14 },
  confirmText: { color: colors.green, fontWeight: '800', marginTop: 10 },
  confirmDetail: { color: colors.muted, marginTop: 8, textAlign: 'center' },
  tokenBox: { width: '100%', backgroundColor: colors.background, borderRadius: 10, padding: 14, marginTop: 18 },
  tokenLabel: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  token: { color: colors.navy, fontSize: 12, marginTop: 8 },
  confirmAction: { marginTop: 18 },
});
