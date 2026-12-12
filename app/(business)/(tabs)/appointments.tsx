import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import { listAppointments, updateAppointmentStatus } from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';
import { formatBusinessDate, formatBusinessTime, localDateKey } from '@/utils/date';
import { getBusinessCategory } from '@/utils/business-category';
import type { AppointmentStatus } from '@/types';

type RangeFilter = 'today' | 'upcoming' | 'all';

export default function AppointmentsScreen() {
  const router = useRouter();
  const { range: rangeParam } = useLocalSearchParams<{ range?: string }>();
  const business = useAuthStore((state) => state.business);
  const role = useAuthStore((state) => state.role);
  const isOwner = role === 'owner';
  const isRestaurant = getBusinessCategory(business?.category) === 'Restaurant/Cafe';
  const isSalon = getBusinessCategory(business?.category) === 'Salon & Beauty';
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const compact = width < 520;
  const [range, setRange] = useState<RangeFilter>(rangeParam === 'upcoming' ? 'upcoming' : 'today');
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | 'all'>('all');
  const timezone = business?.timezone ?? 'Asia/Kolkata';
  const businessId = business?.id;
  const appointmentsQuery = useQuery({
    queryKey: ['business', businessId, 'appointments', 'all'],
    queryFn: () => listAppointments(businessId!),
    enabled: Boolean(businessId),
  });
  useEffect(() => {
    if (rangeParam === 'upcoming') setRange('upcoming');
  }, [rangeParam]);
  const updateMutation = useMutation({
    mutationFn: (item: { id: string; status: AppointmentStatus }) =>
      updateAppointmentStatus({ businessId: businessId!, ...item }),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ['business', businessId] }),
  });

  const filtered = useMemo(() => {
    const now = new Date();
    const todayKey = localDateKey(now, timezone);
    return (appointmentsQuery.data ?? []).filter((item) => {
      const start = new Date(item.startsAt);
      const itemDay = localDateKey(start, timezone);
      if (range === 'today' && itemDay !== todayKey) return false;
      if (range === 'upcoming' && (start <= now || item.status === 'cancelled')) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      return true;
    });
  }, [appointmentsQuery.data, range, statusFilter, timezone]);

  const filters: Array<{ label: string; value: AppointmentStatus | 'all' }> = [
    { label: 'All statuses', value: 'all' },
    { label: 'Pending', value: 'pending' },
    { label: 'Confirmed', value: 'confirmed' },
    { label: 'Completed', value: 'completed' },
    { label: 'Cancelled', value: 'cancelled' },
    { label: 'No-show', value: 'no_show' },
  ];

  return (
    <Screen>
      <View style={[styles.header, compact && styles.headerCompact]}>
        <View><Text style={styles.title}>{isRestaurant ? 'Reservations' : 'Appointments'}</Text><Text style={styles.subtitle}>{isRestaurant ? 'Review and confirm customer reservation requests.' : 'Review and update your bookings.'}</Text></View>
        <Button label={isRestaurant ? '＋  New reservation' : '＋  New appointment'} onPress={() => router.push('/(business)/new-appointment')} style={compact ? styles.fullButton : undefined} />
      </View>
      <View style={styles.rangeRow}>
        {([
          ['today', 'Today'],
          ['upcoming', 'Upcoming'],
          ['all', 'All'],
        ] as const).map(([value, label]) => (
          <Pressable key={value} onPress={() => setRange(value)} style={[styles.rangeButton, range === value && styles.rangeButtonActive]}>
            <Text style={[styles.rangeText, range === value && styles.rangeTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {filters.map((filter) => (
          <Pressable key={filter.value} onPress={() => setStatusFilter(filter.value)} style={[styles.filter, statusFilter === filter.value && styles.filterActive]}>
            <Text style={[styles.filterText, statusFilter === filter.value && styles.filterTextActive]}>{filter.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {appointmentsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
        appointmentsQuery.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load appointments: {appointmentsQuery.error.message}</Text> :
          filtered.length === 0 ? <Text style={styles.empty}>No appointments match these filters.</Text> :
            <ScrollView showsVerticalScrollIndicator={false}>
              {filtered.map((item) => (
                <Card key={item.id} style={styles.row}>
                  <View style={styles.rowMain}>
                    <View style={styles.customerInfo}>
                      <Text style={styles.customer} numberOfLines={1}>{item.customerName}</Text>
                      <Text style={styles.detail} numberOfLines={1}>{item.partySize ? `${item.partySize} guests · ${item.serviceName}` : `${item.serviceName} · ${item.staffName}`}</Text>
                      <Text style={styles.reference}>{item.reference}</Text>
                    </View>
                    <View style={styles.dateInfo}>
                      <Text style={styles.time}>{formatBusinessTime(item.startsAt, timezone)}</Text>
                      <Text style={styles.detail}>{formatBusinessDate(item.startsAt, timezone)}</Text>
                    </View>
                    <View style={[styles.status, statusStyle(item.status)]}><Text style={[styles.statusText, statusTextStyle(item.status)]}>{item.status.replace('_', ' ')}</Text></View>
                  </View>
                  <View style={styles.actions}>
                    {item.status === 'pending' && <Button label="Confirm" onPress={() => updateMutation.mutate({ id: item.id, status: 'confirmed' })} style={styles.actionButton} />}
                    {item.status === 'confirmed' && !isRestaurant && <Button label="Complete" onPress={() => updateMutation.mutate({ id: item.id, status: 'completed' })} style={styles.actionButton} />}
                    {isOwner && isRestaurant && item.partySize && item.status === 'confirmed' && (
                      <Button label="Table / POS" variant="secondary" onPress={() => router.push('/(business)/restaurant-pos')} style={styles.actionButton} />
                    )}
                    {isOwner && isSalon && item.status === 'completed' && (
                      <Button
                        label="Bill / payment"
                        variant="secondary"
                        onPress={() => router.push({ pathname: '/(business)/billing/[appointment]', params: { appointment: item.id } })}
                        style={styles.actionButton}
                      />
                    )}
                    {!item.partySize && (item.status === 'pending' || item.status === 'confirmed') && (
                      <Button label="Reschedule" variant="secondary" onPress={() => router.push({ pathname: '/(business)/reschedule/[id]', params: { id: item.id } })} style={styles.actionButton} />
                    )}
                    {(item.status === 'pending' || item.status === 'confirmed') && (
                      <Button label="Cancel" variant="secondary" onPress={() => updateMutation.mutate({ id: item.id, status: 'cancelled' })} style={styles.actionButton} />
                    )}
                    {item.status === 'confirmed' && new Date(item.startsAt) < new Date() && (
                      <Button label="No-show" variant="secondary" onPress={() => updateMutation.mutate({ id: item.id, status: 'no_show' })} style={styles.actionButton} />
                    )}
                    {updateMutation.isPending && updateMutation.variables?.id === item.id && <ActivityIndicator color={colors.green} />}
                  </View>
                </Card>
              ))}
            </ScrollView>}
      {!!updateMutation.error && <Text accessibilityRole="alert" style={styles.error}>{updateMutation.error.message}</Text>}
    </Screen>
  );
}

function statusStyle(status: AppointmentStatus) {
  if (status === 'pending') return styles.statusPending;
  if (status === 'cancelled' || status === 'no_show') return styles.statusInactive;
  return styles.statusConfirmed;
}

function statusTextStyle(status: AppointmentStatus) {
  if (status === 'pending') return styles.textPending;
  if (status === 'cancelled' || status === 'no_show') return styles.textInactive;
  return styles.textConfirmed;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 12 },
  headerCompact: { flexDirection: 'column', alignItems: 'stretch' },
  fullButton: { width: '100%' },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4 },
  rangeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  rangeButton: { borderRadius: 20, backgroundColor: '#E8EDF4', paddingHorizontal: 14, paddingVertical: 9 },
  rangeButtonActive: { backgroundColor: colors.navy },
  rangeText: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  rangeTextActive: { color: '#fff' },
  filters: { flexDirection: 'row', gap: 8, paddingBottom: 12 },
  filter: { borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 },
  filterActive: { borderColor: colors.green, backgroundColor: '#F0FBF6' },
  filterText: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  filterTextActive: { color: colors.green },
  row: { marginBottom: 10, padding: 14 },
  rowMain: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  customerInfo: { flex: 1, minWidth: 0 },
  customer: { color: colors.text, fontWeight: '800', fontSize: 15 },
  detail: { color: colors.muted, marginTop: 4, fontSize: 12 },
  reference: { color: colors.muted, fontSize: 10, marginTop: 3 },
  dateInfo: { alignItems: 'flex-end' },
  time: { color: colors.green, fontWeight: '800', fontSize: 13 },
  status: { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 5 },
  statusPending: { backgroundColor: '#FEF3C7' },
  statusConfirmed: { backgroundColor: '#DCFCE7' },
  statusInactive: { backgroundColor: '#F1F5F9' },
  statusText: { fontSize: 10, fontWeight: '800', textTransform: 'capitalize' },
  textPending: { color: '#A16207' },
  textConfirmed: { color: '#166534' },
  textInactive: { color: colors.muted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  actionButton: { height: 40, paddingHorizontal: 14 },
  loader: { padding: 32 },
  error: { color: colors.error, marginTop: 12 },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 36 },
});
