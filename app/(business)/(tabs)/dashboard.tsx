import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Clock3, Plus, Scissors, Utensils, Users } from 'lucide-react-native';
import { Screen, Card, Metric, Button } from '@/components/ui';
import { colors } from '@/theme';
import { listAppointments, type AppointmentRecord } from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';
import { formatBusinessDate, formatBusinessTime, formatDateKeyIndia, localDateKey, localDayBounds } from '@/utils/date';
import { addDaysToDateKey, getBusinessCategory } from '@/utils/business-category';

export default function DashboardScreen() {
  const router = useRouter();
  const business = useAuthStore((state) => state.business);
  const role = useAuthStore((state) => state.role);
  const isRestaurant = getBusinessCategory(business?.category) === 'Restaurant/Cafe';
  const { width } = useWindowDimensions();
  const compact = width < 700;
  const timezone = business?.timezone ?? 'Asia/Kolkata';
  const today = localDayBounds(new Date(), timezone);
  const upcomingLastDate = addDaysToDateKey(localDateKey(new Date(), timezone), 7);
  const upcomingEnd = localDayBounds(new Date(`${upcomingLastDate}T12:00:00Z`), timezone).end;
  const appointmentsQuery = useQuery({
    queryKey: ['business', business?.id, 'appointments', today.start],
    queryFn: () => listAppointments(business!.id, today.start, today.end),
    enabled: Boolean(business?.id),
  });
  const upcomingQuery = useQuery({
    queryKey: ['business', business?.id, 'appointments', 'upcoming', today.end, upcomingEnd],
    queryFn: () => listAppointments(business!.id, today.end, upcomingEnd),
    enabled: Boolean(business?.id),
  });
  const todayAppointments = appointmentsQuery.data ?? [];
  const upcomingAppointments = (upcomingQuery.data ?? []).filter((item) => item.status === 'pending' || item.status === 'confirmed');
  const completed = todayAppointments.filter((item) => item.status === 'completed').length;
  const pending = todayAppointments.filter((item) => item.status === 'pending').length;
  const noShows = todayAppointments.filter((item) => item.status === 'no_show').length;
  const actions = [
    { title: isRestaurant ? 'Create reservation' : 'Create appointment', Icon: Plus, path: '/(business)/new-appointment' },
    { title: isRestaurant ? 'Manage menu' : 'Manage services', Icon: isRestaurant ? Utensils : Scissors, path: '/(business)/services' },
    ...(isRestaurant && role === 'owner'
      ? [{ title: 'Tables & POS', Icon: Utensils, path: '/(business)/restaurant-pos' }]
      : [{ title: 'Walk-in queue', Icon: Users, path: '/(business)/queue' }]),
  ] as const;

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={[styles.header, compact && styles.headerCompact]}>
          <View style={styles.heading}>
            <Text style={styles.eyebrow}>{formatBusinessDate(new Date(), timezone, { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase()}</Text>
            <Text style={styles.title} numberOfLines={1}>Good morning, {business?.name ?? 'business'}</Text>
          </View>
          <Button label={isRestaurant ? '＋  New reservation' : '＋  New appointment'} onPress={() => router.push('/(business)/new-appointment')} style={compact ? styles.fullButton : undefined} />
        </View>

        <View style={styles.metrics}>
          <Metric label={isRestaurant ? "Today's reservations" : "Today's appointments"} value={appointmentsQuery.isPending ? '—' : String(todayAppointments.length)} />
          <Metric label="Pending" value={appointmentsQuery.isPending ? '—' : String(pending)} tone="warning" />
          <Metric label="Completed" value={appointmentsQuery.isPending ? '—' : String(completed)} tone="navy" />
          <Metric label="No-shows" value={appointmentsQuery.isPending ? '—' : String(noShows)} tone="warning" />
        </View>

        <View style={[styles.grid, compact && styles.gridCompact]}>
          <Card style={styles.mainCard}>
            <View style={[styles.cardHeader, width < 480 && styles.cardHeaderCompact]}>
              <View>
                <Text style={styles.cardTitle}>{isRestaurant ? "Today's reservations" : "Today's appointments"}</Text>
                <Text style={styles.cardSubtitle}>{formatBusinessDate(new Date(), timezone, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
              </View>
              <Button label={isRestaurant ? 'View reservations' : 'View bookings'} variant="secondary" onPress={() => router.push('/(business)/(tabs)/appointments')} />
            </View>
            {appointmentsQuery.isPending ? (
              <ActivityIndicator color={colors.green} style={styles.state} />
            ) : appointmentsQuery.error ? (
              <Text accessibilityRole="alert" style={styles.error}>Could not load appointments: {appointmentsQuery.error.message}</Text>
            ) : todayAppointments.length === 0 ? (
              <Text style={styles.empty}>{isRestaurant ? 'No reservations scheduled for today.' : 'No appointments scheduled for today.'}</Text>
            ) : todayAppointments.slice(0, 6).map((appointment) => (
              <AppointmentRow key={appointment.id} appointment={appointment} timezone={timezone} compact={width < 500} />
            ))}
            <View style={styles.upcomingSection}>
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.cardTitle}>{isRestaurant ? 'Upcoming reservations' : 'Upcoming appointments'}</Text>
                  <Text style={styles.cardSubtitle}>Next 7 days</Text>
                </View>
                <Button
                  label="View upcoming"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/(business)/(tabs)/appointments', params: { range: 'upcoming' } })}
                />
              </View>
              {upcomingQuery.isPending ? (
                <ActivityIndicator color={colors.green} style={styles.state} />
              ) : upcomingQuery.error ? (
                <Text accessibilityRole="alert" style={styles.error}>Could not load upcoming bookings: {upcomingQuery.error.message}</Text>
              ) : upcomingAppointments.length ? (
                upcomingAppointments.slice(0, 6).map((appointment) => (
                  <AppointmentRow key={appointment.id} appointment={appointment} timezone={timezone} compact={width < 500} showDate />
                ))
              ) : (
                <Text style={styles.empty}>{isRestaurant ? 'No upcoming reservations.' : 'No upcoming appointments.'}</Text>
              )}
            </View>
          </Card>

          <View style={[styles.side, compact && styles.sideCompact]}>
            <Card>
              <Text style={styles.cardTitle}>Quick actions</Text>
              {actions.map(({ title, Icon, path }) => (
                <Pressable key={title} onPress={() => router.push(path)} style={styles.actionRow}>
                  <View style={styles.actionIcon}><Icon size={18} color={colors.navy} /></View>
                  <Text style={styles.actionText}>{title}</Text>
                </Pressable>
              ))}
            </Card>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

function AppointmentRow(props: { appointment: AppointmentRecord; timezone: string; compact: boolean; showDate?: boolean }) {
  const { appointment, timezone, compact, showDate = false } = props;
  const serviceDetail = appointment.partySize
    ? `${appointment.partySize} guests · ${appointment.serviceName}`
    : `${appointment.serviceName} · ${appointment.staffName}`;
  return (
    <View style={[styles.appointmentRow, compact && styles.appointmentRowCompact]}>
      <View style={[styles.timeBox, compact && styles.timeBoxCompact]}>
        <Clock3 size={14} color={colors.green} />
        <Text style={styles.time}>{formatBusinessTime(appointment.startsAt, timezone)}</Text>
      </View>
      <View style={styles.appointmentDetails}>
        <Text style={styles.customer} numberOfLines={1}>{appointment.customerName}</Text>
        <Text style={styles.service} numberOfLines={1}>
          {showDate ? `${formatDateKeyIndia(localDateKey(new Date(appointment.startsAt), timezone))} · ` : ''}{serviceDetail}
        </Text>
      </View>
      <View style={[styles.status, compact && styles.statusCompact, appointment.status === 'pending' && styles.statusPending]}>
        <Text style={[styles.statusText, appointment.status === 'pending' && styles.pendingText]}>{appointment.status.replace('_', ' ')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 24 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, gap: 16 },
  headerCompact: { flexDirection: 'column', alignItems: 'stretch', gap: 14, marginBottom: 18 },
  heading: { flex: 1, minWidth: 0 },
  fullButton: { width: '100%' },
  eyebrow: { color: colors.green, fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  title: { color: colors.text, fontSize: 26, fontWeight: '800', marginTop: 5 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  grid: { flexDirection: 'row', gap: 16 },
  gridCompact: { flexDirection: 'column' },
  mainCard: { flex: 1.6, minWidth: 0 },
  side: { flex: 0.7, minWidth: 0 },
  sideCompact: { marginTop: 16 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 12 },
  cardHeaderCompact: { alignItems: 'flex-start', flexDirection: 'column' },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  cardSubtitle: { color: colors.muted, marginTop: 3 },
  appointmentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 14 },
  upcomingSection: { marginTop: 20, paddingTop: 18, borderTopWidth: 1, borderTopColor: colors.border },
  appointmentRowCompact: { flexWrap: 'wrap', rowGap: 6 },
  timeBox: { width: 82, flexDirection: 'row', gap: 6, alignItems: 'center' },
  timeBoxCompact: { width: 64 },
  appointmentDetails: { flex: 1, minWidth: 0 },
  time: { color: colors.green, fontWeight: '800' },
  customer: { color: colors.text, fontWeight: '700' },
  service: { color: colors.muted, marginTop: 3, fontSize: 12 },
  status: { backgroundColor: '#DCFCE7', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  statusCompact: { marginLeft: 74 },
  statusPending: { backgroundColor: '#FEF3C7' },
  statusText: { color: '#166534', fontSize: 11, fontWeight: '800', textTransform: 'capitalize' },
  pendingText: { color: '#A16207' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, marginTop: 12 },
  actionIcon: { width: 34, height: 34, borderRadius: 9, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: colors.text, fontWeight: '700' },
  state: { padding: 24 },
  empty: { color: colors.muted, paddingVertical: 24, textAlign: 'center' },
  error: { color: colors.error, paddingVertical: 20 },
});
