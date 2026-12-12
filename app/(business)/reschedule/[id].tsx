import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import { listAppointments, listStaff, rescheduleBusinessAppointment } from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';
import { formatDateKeyIndia, localDateKey, parseDateInput, zonedLocalDateTimeToIso } from '@/utils/date';

export default function RescheduleAppointmentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const business = useAuthStore((state) => state.business);
  const businessId = business?.id;
  const timezone = business?.timezone ?? 'Asia/Kolkata';
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [staffId, setStaffId] = useState('');
  const [message, setMessage] = useState('');
  const appointmentsQuery = useQuery({
    queryKey: ['business', businessId, 'appointments', 'all'],
    queryFn: () => listAppointments(businessId!),
    enabled: Boolean(businessId),
  });
  const staffQuery = useQuery({
    queryKey: ['business', businessId, 'staff'],
    queryFn: () => listStaff(businessId!),
    enabled: Boolean(businessId),
  });
  const appointment = appointmentsQuery.data?.find((item) => item.id === id);
  const staff = (staffQuery.data ?? []).filter((item) => item.active);
  useEffect(() => {
    if (!appointment) return;
    setDate((current) => current || formatDateKeyIndia(localDateKey(new Date(appointment.startsAt), timezone)));
    setTime((current) => current || new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(appointment.startsAt)));
    setStaffId((current) => current || appointment.staffId || '');
  }, [appointment, timezone]);

  const mutation = useMutation({
    mutationFn: () => {
      if (!businessId || !appointment) throw new Error('Appointment not found.');
      if (!staffId) throw new Error('Choose a staff member.');
      const dateKey = parseDateInput(date);
      if (!dateKey) throw new Error('Enter a valid date in DD-MM-YYYY format.');
      const startsAt = zonedLocalDateTimeToIso(dateKey, time, timezone);
      if (new Date(startsAt) <= new Date()) throw new Error('Choose a future date and time.');
      return rescheduleBusinessAppointment({ businessId, appointmentId: appointment.id, staffId, startsAt });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['business', businessId] });
      router.replace('/(business)/(tabs)/appointments');
    },
    onError: (error) => setMessage(error.message),
  });

  if (appointmentsQuery.isPending || staffQuery.isPending) return <View style={styles.center}><ActivityIndicator color={colors.green} /></View>;
  if (appointmentsQuery.error || staffQuery.error) return <View style={styles.center}><Text style={styles.error}>{appointmentsQuery.error?.message ?? staffQuery.error?.message}</Text></View>;
  if (!appointment) return <View style={styles.center}><Text style={styles.error}>Appointment not found.</Text></View>;

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Reschedule</Text>
        <Text style={styles.subtitle}>{appointment.customerName} · {appointment.serviceName} · {appointment.reference}</Text>
        <Card>
          <Text style={styles.label}>Staff member</Text>
          {staff.map((member) => (
            <Pressable key={member.id} onPress={() => setStaffId(member.id)} style={[styles.staff, staffId === member.id && styles.staffActive]}>
              <Text style={styles.staffName}>{member.name}</Text>
              <Text style={styles.detail}>{member.role || 'Staff member'}</Text>
            </Pressable>
          ))}
          {!staff.length && <Text style={styles.error}>No active staff members are available.</Text>}
          <View style={styles.fields}>
            <View style={styles.field}><Text style={styles.label}>New date ({timezone})</Text><TextInput value={date} onChangeText={setDate} onBlur={() => {
              const dateKey = parseDateInput(date);
              if (dateKey) setDate(formatDateKeyIndia(dateKey));
            }} placeholder="DD-MM-YYYY" style={styles.input} /></View>
            <View style={styles.field}><Text style={styles.label}>New time</Text><TextInput value={time} onChangeText={setTime} placeholder="HH:MM" style={styles.input} /></View>
          </View>
          <Text style={styles.detail}>The server checks for scheduling conflicts before changing the appointment.</Text>
          {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
          <View style={styles.actions}>
            <Button label={mutation.isPending ? 'Rescheduling…' : 'Save new time'} onPress={() => mutation.mutate()} />
            <Button label="Cancel" variant="secondary" onPress={() => router.replace('/(business)/(tabs)/appointments')} />
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 18 },
  label: { color: colors.text, fontWeight: '700', marginBottom: 8 },
  staff: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, marginBottom: 8 },
  staffActive: { borderColor: colors.green, backgroundColor: '#F0FBF6' },
  staffName: { color: colors.text, fontWeight: '800' },
  detail: { color: colors.muted, fontSize: 12, marginTop: 5 },
  fields: { flexDirection: 'row', gap: 10, marginTop: 10 },
  field: { flex: 1 },
  input: { height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
  error: { color: colors.error },
});
