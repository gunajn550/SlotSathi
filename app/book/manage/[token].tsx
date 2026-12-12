import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react-native';
import { Button, Card } from '@/components/ui';
import { cancelPublicAppointment, getAvailableSlots, getPublicAppointment, reschedulePublicAppointment, type AvailableSlot } from '@/lib/business-data';
import { colors } from '@/theme';
import { formatBusinessDate, formatBusinessTime, localDateKey } from '@/utils/date';

export default function BookingManagementScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const accessToken = String(token ?? '');
  const [rescheduling, setRescheduling] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | null>(null);
  const [message, setMessage] = useState('');
  const bookingQuery = useQuery({
    queryKey: ['public-booking', accessToken],
    queryFn: () => getPublicAppointment(accessToken),
    enabled: Boolean(accessToken),
  });
  const cancelMutation = useMutation({
    mutationFn: () => cancelPublicAppointment(accessToken),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ['public-booking', accessToken] }),
  });
  const booking = bookingQuery.data;
  const isRestaurantReservation = Boolean(booking?.party_size);
  const dateKeys = useMemo(() => {
    if (!booking) return [];
    const firstDate = localDateKey(new Date(), booking.timezone);
    const date = new Date(`${firstDate}T12:00:00Z`);
    return Array.from({ length: 7 }, () => {
      const dateKey = date.toISOString().slice(0, 10);
      date.setUTCDate(date.getUTCDate() + 1);
      return dateKey;
    });
  }, [booking]);
  const date = selectedDate || dateKeys[0] || '';
  const slotsQuery = useQuery({
    queryKey: ['public-available-slots', booking?.business_slug, booking?.service_id, date],
    queryFn: () => getAvailableSlots(booking!.business_slug, booking!.service_id, date),
    enabled: Boolean(rescheduling && booking && date && !isRestaurantReservation),
  });
  const rescheduleMutation = useMutation({
    mutationFn: () => {
      if (!booking || !selectedSlot) throw new Error('Choose a new available time.');
      return reschedulePublicAppointment({ token: accessToken, staffId: selectedSlot.available_staff_id, startsAt: selectedSlot.starts_at });
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['public-booking', accessToken] });
      router.replace(`/book/manage/${result.management_token}`);
    },
    onError: (error) => setMessage(error.message),
  });

  if (bookingQuery.isPending) return <View style={styles.center}><ActivityIndicator color={colors.green} size="large" /></View>;
  if (bookingQuery.error || !booking) {
    return <View style={styles.center}><Text style={styles.error}>{bookingQuery.error?.message ?? 'Booking not found.'}</Text></View>;
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
      <Card style={styles.card}>
        <CheckCircle2 size={40} color={booking.status === 'cancelled' ? colors.muted : colors.green} />
        <Text style={styles.title}>{isRestaurantReservation ? 'Manage your reservation' : 'Manage your appointment'}</Text>
        <Text style={styles.reference}>{booking.reference} · {booking.status.replace('_', ' ')}</Text>
        <Text style={styles.detail}>{booking.business_name}</Text>
        <Text style={styles.detail}>{booking.service_name}{booking.staff_name ? ` with ${booking.staff_name}` : ''}</Text>
        {isRestaurantReservation && <Text style={styles.detail}>{booking.party_size} guests</Text>}
        <Text style={styles.detail}>{formatBusinessDate(booking.starts_at, booking.timezone, { weekday: 'long', month: 'long', day: 'numeric' })} · {formatBusinessTime(booking.starts_at, booking.timezone)}</Text>
        {!!cancelMutation.error && <Text accessibilityRole="alert" style={styles.error}>{cancelMutation.error.message}</Text>}
        {booking.status === 'confirmed' || booking.status === 'pending' ? (
          <>
            {!isRestaurantReservation && <Button label={rescheduling ? 'Close rescheduling' : 'Reschedule appointment'} variant="secondary" onPress={() => { setMessage(''); setRescheduling((value) => !value); }} style={styles.cancel} />}
            {rescheduling && (
              <View style={styles.reschedulePanel}>
                <Text style={styles.panelTitle}>Choose another date</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dates}>
                  {dateKeys.map((dateKey) => (
                    <Pressable key={dateKey} onPress={() => { setSelectedDate(dateKey); setSelectedSlot(null); }}>
                      <View style={[styles.date, dateKey === date && styles.dateActive]}>
                        <Text style={[styles.dateLabel, dateKey === date && styles.dateLabelActive]}>{new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${dateKey}T12:00:00Z`))}</Text>
                        <Text style={[styles.dateLabel, dateKey === date && styles.dateLabelActive]}>{dateKey.slice(8)}</Text>
                      </View>
                    </Pressable>
                  ))}
                </ScrollView>
                {slotsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
                  slotsQuery.error ? <Text style={styles.error}>{slotsQuery.error.message}</Text> :
                    slotsQuery.data?.length ? (
                      <View style={styles.times}>
                        {slotsQuery.data.map((slot) => {
                          const active = selectedSlot?.starts_at === slot.starts_at && selectedSlot.available_staff_id === slot.available_staff_id;
                          return (
                            <Pressable key={`${slot.starts_at}-${slot.available_staff_id}`} onPress={() => setSelectedSlot(slot)}>
                              <View style={[styles.time, active && styles.timeActive]}>
                                <Text style={[styles.timeText, active && styles.timeTextActive]}>{formatBusinessTime(slot.starts_at, booking.timezone)}</Text>
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : <Text style={styles.detail}>No available times on this date.</Text>}
                {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
                <Button label={rescheduleMutation.isPending ? 'Rescheduling…' : 'Confirm new time'} onPress={() => rescheduleMutation.mutate()} style={styles.confirm} />
              </View>
            )}
            <Button label={cancelMutation.isPending ? 'Cancelling…' : isRestaurantReservation ? 'Cancel reservation' : 'Cancel appointment'} variant="secondary" onPress={() => cancelMutation.mutate()} style={styles.cancel} />
          </>
        ) : null}
        <Button label="Back to booking page" onPress={() => router.replace(`/book/${booking.business_slug}`)} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 20 },
  scrollContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 460, alignItems: 'center', padding: 24 },
  title: { color: colors.text, fontSize: 23, fontWeight: '800', textAlign: 'center', marginTop: 12 },
  reference: { color: colors.green, fontWeight: '800', marginTop: 12, textTransform: 'capitalize' },
  detail: { color: colors.muted, marginTop: 10, textAlign: 'center' },
  cancel: { marginVertical: 18 },
  reschedulePanel: { width: '100%', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 16 },
  panelTitle: { color: colors.text, fontWeight: '800', marginBottom: 10 },
  dates: { flexDirection: 'row', gap: 7, paddingBottom: 10 },
  date: { width: 52, height: 58, borderRadius: 10, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  dateActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  dateLabel: { color: colors.muted, fontSize: 11 },
  dateLabelActive: { color: '#fff' },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8 },
  time: { borderWidth: 1, borderColor: colors.border, borderRadius: 9, paddingVertical: 9, paddingHorizontal: 10 },
  timeActive: { backgroundColor: colors.green, borderColor: colors.green },
  timeText: { color: colors.text, fontWeight: '700', fontSize: 12 },
  timeTextActive: { color: '#fff' },
  loader: { padding: 16 },
  confirm: { marginTop: 16 },
  error: { color: colors.error, marginTop: 12, textAlign: 'center' },
});
