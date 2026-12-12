import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { getBusinessCategory } from '@/utils/business-category';

type SettingsRow = {
  min_notice_minutes: number;
  max_advance_days: number;
  cancellation_notice_hours: number;
  reservation_duration_minutes: number;
  email_notifications: boolean;
  whatsapp_notifications: boolean;
};

const initialSettings: SettingsRow = {
  min_notice_minutes: 60,
  max_advance_days: 90,
  cancellation_notice_hours: 12,
  reservation_duration_minutes: 90,
  email_notifications: true,
  whatsapp_notifications: false,
};

export default function BookingSettingsScreen() {
  const router = useRouter();
  const business = useAuthStore((state) => state.business);
  const isRestaurant = getBusinessCategory(business?.category) === 'Restaurant/Cafe';
  const businessId = business?.id;
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState(initialSettings);
  const [message, setMessage] = useState('');
  const settingsKey = ['business', businessId, 'settings'];
  const settingsQuery = useQuery({
    queryKey: settingsKey,
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data, error } = await supabase.from('business_settings')
        .select('min_notice_minutes, max_advance_days, cancellation_notice_hours, email_notifications, whatsapp_notifications, reservation_duration_minutes')
        .eq('business_id', businessId!).single();
      if (error) throw error;
      return data as SettingsRow;
    },
    enabled: Boolean(businessId),
  });
  useEffect(() => {
    if (settingsQuery.data) setSettings(settingsQuery.data);
  }, [settingsQuery.data]);

  const save = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      if (!Number.isInteger(settings.min_notice_minutes) || settings.min_notice_minutes < 0 ||
          !Number.isInteger(settings.max_advance_days) || settings.max_advance_days < 1 || settings.max_advance_days > 365 ||
          !Number.isInteger(settings.cancellation_notice_hours) || settings.cancellation_notice_hours < 0 ||
          !Number.isInteger(settings.reservation_duration_minutes) || settings.reservation_duration_minutes < 30 || settings.reservation_duration_minutes > 360) {
        throw new Error('Enter whole numbers in the allowed range.');
      }
      const { error } = await supabase.from('business_settings').upsert({ business_id: businessId, ...settings });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: settingsKey });
      if (isRestaurant) {
        await queryClient.invalidateQueries({ queryKey: ['business', businessId, 'restaurant-reservation-slots'] });
      }
      setMessage('Booking settings saved.');
    },
    onError: (error) => setMessage(error.message),
  });

  const setNumber = (key: 'min_notice_minutes' | 'max_advance_days' | 'cancellation_notice_hours' | 'reservation_duration_minutes', value: string) => {
    setSettings((current) => ({ ...current, [key]: value === '' ? 0 : Number(value) }));
  };

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Button label="‹  Settings" variant="secondary" onPress={() => router.replace('/(business)/(tabs)/settings')} style={styles.back} />
        <Text style={styles.title}>Booking policies</Text>
        <Text style={styles.subtitle}>These rules are checked by the server when a customer books.</Text>
        {settingsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
          settingsQuery.error ? <Text style={styles.error}>{settingsQuery.error.message}</Text> : (
            <Card>
              <NumberField label="Minimum notice (minutes)" value={String(settings.min_notice_minutes)} onChangeText={(value) => setNumber('min_notice_minutes', value)} />
              <NumberField label="Maximum advance booking (days)" value={String(settings.max_advance_days)} onChangeText={(value) => setNumber('max_advance_days', value)} />
              <NumberField label="Cancellation notice (hours)" value={String(settings.cancellation_notice_hours)} onChangeText={(value) => setNumber('cancellation_notice_hours', value)} />
              {isRestaurant && <NumberField label="Reservation duration (minutes)" value={String(settings.reservation_duration_minutes)} onChangeText={(value) => setNumber('reservation_duration_minutes', value)} />}
              <Text style={styles.section}>Notification preferences</Text>
              <Text style={styles.note}>These save your preferences. Message delivery requires provider credentials and templates to be configured.</Text>
              <Toggle label="Email notification preference" value={settings.email_notifications} onValueChange={(email_notifications) => setSettings((current) => ({ ...current, email_notifications }))} />
              <Toggle label="WhatsApp notification preference" value={settings.whatsapp_notifications} onValueChange={(whatsapp_notifications) => setSettings((current) => ({ ...current, whatsapp_notifications }))} />
              {!!message && <Text accessibilityRole="alert" style={message.endsWith('saved.') ? styles.success : styles.error}>{message}</Text>}
              <View style={styles.action}><Button label={save.isPending ? 'Saving…' : 'Save settings'} onPress={() => save.mutate()} /></View>
            </Card>
          )}
      </ScrollView>
    </Screen>
  );
}

function NumberField(props: { label: string; value: string; onChangeText: (value: string) => void }) {
  return <View style={styles.field}><Text style={styles.label}>{props.label}</Text><TextInput value={props.value} onChangeText={props.onChangeText} keyboardType="number-pad" style={styles.input} /></View>;
}

function Toggle(props: { label: string; value: boolean; onValueChange: (value: boolean) => void }) {
  return <View style={styles.toggle}><Text style={styles.toggleLabel}>{props.label}</Text><Switch value={props.value} onValueChange={props.onValueChange} trackColor={{ true: colors.green }} /></View>;
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', marginBottom: 16 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 18, lineHeight: 20 },
  field: { marginBottom: 10 },
  label: { color: colors.text, fontWeight: '700', marginTop: 12, marginBottom: 7, fontSize: 13 },
  input: { height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  section: { color: colors.text, fontWeight: '800', fontSize: 16, marginTop: 24 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 7 },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, marginTop: 10, paddingTop: 10, gap: 12 },
  toggleLabel: { color: colors.text, fontWeight: '600', flex: 1 },
  loader: { padding: 32 },
  action: { marginTop: 20 },
  error: { color: colors.error, marginTop: 12 },
  success: { color: colors.green, marginTop: 12 },
});
