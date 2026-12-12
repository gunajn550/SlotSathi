import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { formatDateKeyIndia, localDateKey, parseDateInput } from '@/utils/date';

type BusinessHour = { day_of_week: number; opens_at: string; closes_at: string; closed: boolean };
type Holiday = { id: string; holiday_date: string; name: string | null };
const dayLabels = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function BusinessHoursScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const returnToAppointment = from === 'appointment';
  const business = useAuthStore((state) => state.business);
  const businessId = business?.id;
  const queryClient = useQueryClient();
  const [hours, setHours] = useState<BusinessHour[]>([]);
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayName, setHolidayName] = useState('');
  const [message, setMessage] = useState('');
  const hoursKey = ['business', businessId, 'hours'];
  const holidaysKey = ['business', businessId, 'holidays'];
  const hoursQuery = useQuery({
    queryKey: hoursKey,
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data, error } = await supabase.from('business_hours').select('day_of_week, opens_at, closes_at, closed').eq('business_id', businessId!).order('day_of_week');
      if (error) throw error;
      return (data ?? []) as BusinessHour[];
    },
    enabled: Boolean(businessId),
  });
  const holidaysQuery = useQuery({
    queryKey: holidaysKey,
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data, error } = await supabase.from('business_holidays').select('id, holiday_date, name').eq('business_id', businessId!).order('holiday_date');
      if (error) throw error;
      return (data ?? []) as Holiday[];
    },
    enabled: Boolean(businessId),
  });
  useEffect(() => {
    if (hoursQuery.data) setHours(hoursQuery.data.map((item) => ({ ...item, opens_at: item.opens_at.slice(0, 5), closes_at: item.closes_at.slice(0, 5) })));
  }, [hoursQuery.data]);

  const saveHours = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      for (const item of hours) {
        const validTime = (value: string) => {
          if (!/^\d{2}:\d{2}$/.test(value)) return false;
          const [hour, minute] = value.split(':').map(Number);
          return hour <= 23 && minute <= 59;
        };
        if (!item.closed && (!validTime(item.opens_at) || !validTime(item.closes_at) || item.opens_at >= item.closes_at)) {
          throw new Error(`Set valid opening and closing times for ${dayLabels[item.day_of_week]}.`);
        }
      }
      const { error } = await supabase.from('business_hours').upsert(
        hours.map((item) => ({ ...item, business_id: businessId })),
        { onConflict: 'business_id,day_of_week' },
      );
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: hoursKey });
      await queryClient.invalidateQueries({ queryKey: ['business', businessId, 'available-slots'] });
      await queryClient.invalidateQueries({ queryKey: ['business', businessId, 'restaurant-reservation-slots'] });
      if (returnToAppointment) {
        router.back();
        return;
      }
      setMessage('Business hours saved.');
    },
    onError: (error) => setMessage(error.message),
  });
  const addHoliday = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const today = localDateKey(new Date(), business?.timezone ?? 'Asia/Kolkata');
      const holidayDateKey = parseDateInput(holidayDate);
      if (!holidayDateKey || holidayDateKey <= today) throw new Error('Choose a valid future holiday date (DD-MM-YYYY).');
      const { error } = await supabase.from('business_holidays').insert({
        business_id: businessId,
        holiday_date: holidayDateKey,
        name: holidayName.trim() || 'Business closed',
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: holidaysKey });
      await queryClient.invalidateQueries({ queryKey: ['business', businessId, 'restaurant-reservation-slots'] });
      setHolidayDate('');
      setHolidayName('');
      setMessage('Holiday added.');
    },
    onError: (error) => setMessage(error.message),
  });
  const deleteHoliday = useMutation({
    mutationFn: async (id: string) => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.from('business_holidays').delete().eq('id', id).eq('business_id', businessId!);
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: holidaysKey });
      await queryClient.invalidateQueries({ queryKey: ['business', businessId, 'restaurant-reservation-slots'] });
    },
    onError: (error) => setMessage(error.message),
  });

  const updateHour = (day: number, patch: Partial<BusinessHour>) => {
    setHours((current) => current.map((item) => item.day_of_week === day ? { ...item, ...patch } : item));
  };

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Button
          label={returnToAppointment ? '‹  Appointment' : '‹  Settings'}
          variant="secondary"
          onPress={() => returnToAppointment ? router.back() : router.replace('/(business)/(tabs)/settings')}
          style={styles.back}
        />
        <Text style={styles.title}>Business hours</Text>
        <Text style={styles.subtitle}>Times are in {business?.timezone ?? 'Asia/Kolkata'}.</Text>
        {hoursQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
          hoursQuery.error ? <Text style={styles.error}>{hoursQuery.error.message}</Text> : (
            <Card style={styles.card}>
              {hours.map((item) => (
                <View key={item.day_of_week} style={styles.dayRow}>
                  <View style={styles.dayHeader}>
                    <Text style={styles.dayName}>{dayLabels[item.day_of_week]}</Text>
                    <View style={styles.closedToggle}><Text style={styles.hint}>{item.closed ? 'Closed' : 'Open'}</Text><Switch value={item.closed} onValueChange={(closed) => updateHour(item.day_of_week, { closed })} trackColor={{ true: colors.green }} /></View>
                  </View>
                  {!item.closed && (
                    <View style={styles.timeRow}>
                      <TextInput value={item.opens_at} onChangeText={(opens_at) => updateHour(item.day_of_week, { opens_at })} style={styles.timeInput} placeholder="09:00" />
                      <Text style={styles.hint}>to</Text>
                      <TextInput value={item.closes_at} onChangeText={(closes_at) => updateHour(item.day_of_week, { closes_at })} style={styles.timeInput} placeholder="18:00" />
                    </View>
                  )}
                </View>
              ))}
              {!!message && <Text accessibilityRole="alert" style={message.endsWith('saved.') ? styles.success : styles.error}>{message}</Text>}
              <View style={styles.action}><Button label={saveHours.isPending ? 'Saving…' : 'Save hours'} onPress={() => saveHours.mutate()} /></View>
            </Card>
          )}

        <Text style={styles.sectionTitle}>Holidays and closures</Text>
        <Card style={styles.card}>
          <TextInput value={holidayDate} onChangeText={setHolidayDate} onBlur={() => {
            const dateKey = parseDateInput(holidayDate);
            if (dateKey) setHolidayDate(formatDateKeyIndia(dateKey));
          }} placeholder="Date (DD-MM-YYYY)" style={styles.input} />
          <TextInput value={holidayName} onChangeText={setHolidayName} placeholder="Reason (optional)" style={[styles.input, styles.secondInput]} />
          <View style={styles.addButton}><Button label={addHoliday.isPending ? 'Adding…' : 'Add closure'} onPress={() => addHoliday.mutate()} /></View>
          {holidaysQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
            holidaysQuery.error ? <Text style={styles.error}>{holidaysQuery.error.message}</Text> :
              holidaysQuery.data?.length ? holidaysQuery.data.map((holiday) => (
                <View key={holiday.id} style={styles.holidayRow}>
                  <View style={{ flex: 1 }}><Text style={styles.dayName}>{formatDateKeyIndia(holiday.holiday_date)}</Text><Text style={styles.hint}>{holiday.name}</Text></View>
                  <Button label="Remove" variant="secondary" onPress={() => deleteHoliday.mutate(holiday.id)} style={styles.removeButton} />
                </View>
              )) : <Text style={styles.hint}>No upcoming closures.</Text>}
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', marginBottom: 16 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 16 },
  card: { marginBottom: 18 },
  dayRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 11 },
  dayHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  dayName: { color: colors.text, fontWeight: '700' },
  closedToggle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  timeInput: { height: 40, width: 90, borderWidth: 1, borderColor: colors.border, borderRadius: 9, paddingHorizontal: 10, backgroundColor: '#fff' },
  hint: { color: colors.muted, fontSize: 12 },
  action: { marginTop: 18 },
  loader: { padding: 20 },
  input: { height: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  secondInput: { marginTop: 8 },
  addButton: { marginTop: 10, marginBottom: 8 },
  sectionTitle: { color: colors.text, fontWeight: '800', fontSize: 18, marginBottom: 10 },
  holidayRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 12, gap: 10 },
  removeButton: { height: 38, paddingHorizontal: 10 },
  error: { color: colors.error, marginTop: 10 },
  success: { color: colors.green, marginTop: 10 },
});
