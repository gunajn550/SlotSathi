import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import { createBusinessRestaurantReservation, createManualAppointment, getAvailableSlots, getRestaurantReservationSlots, listServices, listStaff } from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';
import { formatBusinessTime, formatDateKeyIndia, localDateKey, parseDateInput } from '@/utils/date';
import { addDaysToDateKey, getBusinessCategory, getCategoryCopy } from '@/utils/business-category';

export default function NewAppointmentScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const business = useAuthStore((state) => state.business);
  const isRestaurant = getBusinessCategory(business?.category) === 'Restaurant/Cafe';
  const categoryCopy = getCategoryCopy(business?.category);
  const businessId = business?.id;
  const timezone = business?.timezone ?? 'Asia/Kolkata';
  const today = localDateKey(new Date(), timezone);
  const suggestedDate = addDaysToDateKey(today, 1);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [dateInput, setDateInput] = useState(formatDateKeyIndia(suggestedDate));
  const dateKey = parseDateInput(dateInput);
  const [selectedSlotStart, setSelectedSlotStart] = useState('');
  const [message, setMessage] = useState('');

  const servicesQuery = useQuery({
    queryKey: ['business', businessId, 'services'],
    queryFn: () => listServices(businessId!),
    enabled: Boolean(businessId),
  });
  const staffQuery = useQuery({
    queryKey: ['business', businessId, 'staff'],
    queryFn: () => listStaff(businessId!),
    enabled: Boolean(businessId),
  });
  const slotsQuery = useQuery({
    queryKey: ['business', businessId, 'available-slots', serviceId, dateKey],
    queryFn: () => getAvailableSlots(business!.slug, serviceId, dateKey!),
    enabled: Boolean(!isRestaurant && business?.slug && serviceId && staffId && dateKey),
  });

  const services = (servicesQuery.data ?? []).filter((service) => service.active);
  const staff = (staffQuery.data ?? []).filter((member) => member.active);
  const availableSlots = (slotsQuery.data ?? []).filter((slot) => slot.available_staff_id === staffId);
  const selectedSlot = availableSlots.find((slot) => slot.starts_at === selectedSlotStart);
  const addService = () => router.push({ pathname: '/(business)/services', params: { from: 'appointment' } });
  const addStaff = () => router.push({ pathname: '/(business)/staff', params: { from: 'appointment' } });
  const editHours = () => router.push({ pathname: '/(business)/business-hours', params: { from: 'appointment' } });
  const tryNextDate = () => {
    const baseDate = dateKey ?? today;
    setDateInput(formatDateKeyIndia(addDaysToDateKey(baseDate, 1)));
    setSelectedSlotStart('');
    setMessage('');
  };

  useEffect(() => {
    if (!serviceId && services.length) setServiceId(services[0].id);
  }, [serviceId, services]);
  useEffect(() => {
    if (!staffId && staff.length) setStaffId(staff[0].id);
  }, [staffId, staff]);

  const createMutation = useMutation({
    mutationFn: () => {
      if (!businessId) throw new Error('Business context is missing. Sign in again.');
      if (!customerName.trim()) throw new Error('Enter the customer name.');
      if (!serviceId || !staffId) throw new Error(`Choose a ${categoryCopy.collectionSingular} and staff member.`);
      if (!selectedSlot) throw new Error('Choose an available time slot.');
      const startsAt = selectedSlot.starts_at;
      if (new Date(startsAt) <= new Date()) throw new Error('Choose a future date and time.');
      return createManualAppointment({ businessId, customerName, phone, serviceId, staffId, startsAt });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['business', businessId] });
      router.replace({ pathname: '/(business)/(tabs)/appointments', params: { range: 'upcoming' } });
    },
    onError: (error) => setMessage(error.message),
  });

  if (isRestaurant && businessId && business?.slug) {
    return <RestaurantReservationForm businessId={businessId} slug={business.slug} timezone={timezone} />;
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>New appointment</Text>
        <Text style={styles.subtitle}>Add a booking for a customer.</Text>
        <Card style={styles.form}>
          <Text style={styles.section}>Customer</Text>
          <Field label="Name" value={customerName} onChangeText={setCustomerName} placeholder="Customer name" />
          <Field label="Phone (optional)" value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" />

          <View style={styles.sectionHeader}>
            <Text style={styles.section}>{categoryCopy.collectionSingular[0].toUpperCase()}{categoryCopy.collectionSingular.slice(1)}</Text>
            <Pressable onPress={addService} style={styles.addAction} accessibilityRole="button">
              <Text style={styles.addActionText}>＋ Add {categoryCopy.collectionSingular}</Text>
            </Pressable>
          </View>
          {servicesQuery.isPending ? <ActivityIndicator color={colors.green} /> : servicesQuery.error ? <Text style={styles.error}>{servicesQuery.error.message}</Text> :
            services.length ? services.map((service) => (
              <SelectableRow key={service.id} selected={service.id === serviceId} title={service.name} detail={`₹${service.price} · ${service.duration_minutes} min`} onPress={() => { setServiceId(service.id); setSelectedSlotStart(''); setMessage(''); }} />
            )) : <Text style={styles.empty}>No {categoryCopy.collectionPlural.toLowerCase()} yet. Add one before booking.</Text>}

          <View style={styles.sectionHeader}>
            <Text style={styles.section}>Staff member</Text>
            <Pressable onPress={addStaff} style={styles.addAction} accessibilityRole="button">
              <Text style={styles.addActionText}>＋ Add staff</Text>
            </Pressable>
          </View>
          {staffQuery.isPending ? <ActivityIndicator color={colors.green} /> : staffQuery.error ? <Text style={styles.error}>{staffQuery.error.message}</Text> :
            staff.length ? staff.map((member) => (
              <SelectableRow key={member.id} selected={member.id === staffId} title={member.name} detail={member.role || 'Staff'} onPress={() => { setStaffId(member.id); setSelectedSlotStart(''); setMessage(''); }} />
            )) : <Text style={styles.empty}>No active staff members. Use “Add staff” to continue.</Text>}

          <Text style={styles.section}>Date and time ({timezone})</Text>
          <Field label="Date" value={dateInput} onChangeText={(value) => { setDateInput(value); setSelectedSlotStart(''); setMessage(''); }} onBlur={() => { if (dateKey) setDateInput(formatDateKeyIndia(dateKey)); }} placeholder="DD-MM-YYYY" />
          <Text style={styles.hint}>Choose an open time. Slots follow business hours and service duration.</Text>
          <View style={styles.slots}>
            {staffQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.slotLoader} /> :
              !staff.length ? <Text style={styles.empty}>Add an active staff member to see available times.</Text> :
                !staffId ? <Text style={styles.empty}>Choose a staff member to see available times.</Text> :
                  !serviceId ? <Text style={styles.empty}>Add or select a service to see available times.</Text> :
                  !dateKey ? <Text style={styles.empty}>Enter a valid date in DD-MM-YYYY format.</Text> :
              slotsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.slotLoader} /> :
                slotsQuery.error ? <Text accessibilityRole="alert" style={styles.error}>{slotsQuery.error.message}</Text> :
                  availableSlots.length ? availableSlots.map((slot) => {
                    const active = selectedSlotStart === slot.starts_at;
                    return (
                      <Pressable
                        key={`${slot.starts_at}-${slot.available_staff_id}`}
                        onPress={() => { setSelectedSlotStart(slot.starts_at); setMessage(''); }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <View style={[styles.slot, active && styles.slotActive]}>
                          <Text style={[styles.slotText, active && styles.slotTextActive]}>{formatBusinessTime(slot.starts_at, timezone)}</Text>
                        </View>
                      </Pressable>
                    );
                  }) : (
                    <View style={styles.emptySlots}>
                      <Text style={styles.empty}>No available slots for this date and staff member. Try another future date during business hours.</Text>
                      <Button label="Try next day" variant="secondary" onPress={tryNextDate} />
                      <Button label="Edit business hours" variant="secondary" onPress={editHours} />
                    </View>
                  )}
          </View>
          {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
          <View style={styles.actions}>
            <Button label={createMutation.isPending ? 'Saving…' : 'Create appointment'} onPress={() => createMutation.mutate()} />
            <Button label="Cancel" variant="secondary" onPress={() => router.replace('/(business)/(tabs)/appointments')} />
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

function RestaurantReservationForm(props: { businessId: string; slug: string; timezone: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const today = localDateKey(new Date(), props.timezone);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [partySize, setPartySize] = useState('2');
  const [dateInput, setDateInput] = useState(formatDateKeyIndia(addDaysToDateKey(today, 1)));
  const dateKey = parseDateInput(dateInput);
  const [selectedStart, setSelectedStart] = useState('');
  const [message, setMessage] = useState('');
  const slotsQuery = useQuery({
    queryKey: ['business', props.businessId, 'restaurant-reservation-slots', dateKey],
    queryFn: () => getRestaurantReservationSlots(props.slug, dateKey!),
    enabled: Boolean(dateKey),
    refetchOnMount: 'always',
  });
  const createMutation = useMutation({
    mutationFn: () => {
      const count = Number(partySize);
      if (!customerName.trim()) throw new Error('Enter the customer name.');
      if (!Number.isInteger(count) || count < 1 || count > 30) throw new Error('Party size must be between 1 and 30.');
      if (!selectedStart) throw new Error('Choose a reservation time.');
      if (new Date(selectedStart) <= new Date()) throw new Error('Choose a future reservation time.');
      return createBusinessRestaurantReservation({
        businessId: props.businessId,
        startsAt: selectedStart,
        partySize: count,
        customerName,
        phone,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['business', props.businessId] });
      router.replace({ pathname: '/(business)/(tabs)/appointments', params: { range: 'upcoming' } });
    },
    onError: (error) => setMessage(error.message),
  });
  const nextDate = () => {
    const base = dateKey ?? today;
    setDateInput(formatDateKeyIndia(addDaysToDateKey(base, 1)));
    setSelectedStart('');
    setMessage('');
  };
  const categoryCopy = getCategoryCopy('Restaurant/Cafe');

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>New reservation</Text>
        <Text style={styles.subtitle}>Add a restaurant reservation for a customer.</Text>
        <Card style={styles.form}>
          <Text style={styles.section}>Customer</Text>
          <Field label="Name" value={customerName} onChangeText={setCustomerName} placeholder="Customer name" />
          <Field label="Phone (optional)" value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" />
          <Field label="Party size" value={partySize} onChangeText={setPartySize} placeholder="2" keyboardType="numeric" />

          <Text style={[styles.section, { marginTop: 18 }]}>Reservation date and time ({props.timezone})</Text>
          <Field label="Date" value={dateInput} onChangeText={(value) => { setDateInput(value); setSelectedStart(''); setMessage(''); }} onBlur={() => { if (dateKey) setDateInput(formatDateKeyIndia(dateKey)); }} placeholder="DD-MM-YYYY" />
          <Text style={styles.hint}>Reservation times follow your business hours and the duration in Booking policies.</Text>
          <View style={styles.slots}>
            {!dateKey ? <Text style={styles.empty}>Enter a valid date in DD-MM-YYYY format.</Text> :
              slotsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.slotLoader} /> :
                slotsQuery.error ? <Text accessibilityRole="alert" style={styles.error}>{slotsQuery.error.message}</Text> :
                  slotsQuery.data?.length ? slotsQuery.data.map((slot) => {
                    const active = selectedStart === slot.starts_at;
                    return (
                      <Pressable key={slot.starts_at} onPress={() => { setSelectedStart(slot.starts_at); setMessage(''); }} accessibilityRole="button" accessibilityState={{ selected: active }}>
                        <View style={[styles.slot, active && styles.slotActive]}>
                          <Text style={[styles.slotText, active && styles.slotTextActive]}>{formatBusinessTime(slot.starts_at, props.timezone)}</Text>
                        </View>
                      </Pressable>
                    );
                  }) : (
                    <View style={styles.emptySlots}>
                      <Text style={styles.empty}>No reservation times on this date. Try another open day.</Text>
                      <Button label="Try next day" variant="secondary" onPress={nextDate} />
                      <Button label="Edit business hours" variant="secondary" onPress={() => router.push({ pathname: '/(business)/business-hours', params: { from: 'appointment' } })} />
                    </View>
                  )}
          </View>
          {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
          <View style={styles.actions}>
            <Button label={createMutation.isPending ? 'Saving…' : `Create ${categoryCopy.bookingSingular}`} onPress={() => createMutation.mutate()} />
            <Button label="Cancel" variant="secondary" onPress={() => router.replace('/(business)/(tabs)/appointments')} />
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; keyboardType?: 'default' | 'phone-pad' | 'numeric'; onBlur?: () => void }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput value={props.value} onChangeText={props.onChangeText} onBlur={props.onBlur} placeholder={props.placeholder} keyboardType={props.keyboardType ?? 'default'} style={styles.input} />
    </View>
  );
}

function SelectableRow(props: { selected: boolean; title: string; detail: string; onPress: () => void }) {
  return (
    <Pressable onPress={props.onPress}>
      <View style={[styles.selectRow, props.selected && styles.selectRowActive]}>
        <View style={{ flex: 1 }}><Text style={styles.selectTitle}>{props.title}</Text><Text style={styles.hint}>{props.detail}</Text></View>
        <Text style={styles.radio}>{props.selected ? '●' : '○'}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 18 },
  form: { gap: 4 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 18, marginBottom: 8 },
  section: { color: colors.text, fontSize: 16, fontWeight: '800' },
  addAction: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 9, backgroundColor: '#F0FBF6' },
  addActionText: { color: colors.green, fontWeight: '800', fontSize: 12 },
  field: { flex: 1, minWidth: 0 },
  label: { color: colors.text, fontWeight: '700', marginTop: 10, marginBottom: 6, fontSize: 13 },
  input: { height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  selectRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, marginTop: 7 },
  selectRowActive: { borderColor: colors.green, backgroundColor: '#F0FBF6' },
  selectTitle: { color: colors.text, fontWeight: '700' },
  radio: { color: colors.green, fontSize: 18, marginLeft: 12 },
  hint: { color: colors.muted, fontSize: 12, marginTop: 4 },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  slot: { minWidth: 84, height: 42, borderWidth: 1, borderColor: colors.border, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, backgroundColor: '#fff' },
  slotActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  slotText: { color: colors.text, fontWeight: '700', fontSize: 12 },
  slotTextActive: { color: '#fff' },
  slotLoader: { padding: 12 },
  emptySlots: { gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 22 },
  error: { color: colors.error, marginTop: 12 },
  empty: { color: colors.muted, paddingVertical: 8 },
});
