import React, { useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Screen, Card, Metric } from '@/components/ui';
import { colors } from '@/theme';
import { listAppointments, listBusinessBillReport, listStaff } from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';
import { formatBusinessDate, localDateKey } from '@/utils/date';
import { getBusinessCategory } from '@/utils/business-category';

export default function ReportsScreen() {
  const business = useAuthStore((state) => state.business);
  const role = useAuthStore((state) => state.role);
  const isOwner = role === 'owner';
  const isRestaurant = getBusinessCategory(business?.category) === 'Restaurant/Cafe';
  const isSalon = getBusinessCategory(business?.category) === 'Salon & Beauty';
  const businessId = business?.id;
  const timezone = business?.timezone ?? 'Asia/Kolkata';
  const { width } = useWindowDimensions();
  const { from, to } = useMemo(() => {
    const end = new Date();
    return {
      from: new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000).toISOString(),
      to: end.toISOString(),
    };
  }, []);
  const appointmentsQuery = useQuery({
    queryKey: ['business', businessId, 'appointments', 'reports', from, to],
    queryFn: () => listAppointments(businessId!, from, to),
    enabled: Boolean(businessId),
  });
  const billsQuery = useQuery({
    queryKey: ['business', businessId, 'bills', 'reports', from, to],
    queryFn: () => listBusinessBillReport(businessId!, from, to),
    enabled: Boolean(businessId && isOwner && (isSalon || isRestaurant)),
  });
  const staffQuery = useQuery({
    queryKey: ['business', businessId, 'staff'],
    queryFn: () => listStaff(businessId!),
    enabled: Boolean(businessId),
  });
  const appointments = appointmentsQuery.data ?? [];
  const completed = appointments.filter((item) => item.status === 'completed');
  const cancelled = appointments.filter((item) => item.status === 'cancelled');
  const noShows = appointments.filter((item) => item.status === 'no_show');
  const activeAppointments = appointments.filter((item) => item.status !== 'cancelled');
  const completionRate = activeAppointments.length ? Math.round(completed.length / activeAppointments.length * 100) : 0;
  const cancellationRate = appointments.length ? Math.round(cancelled.length / appointments.length * 100) : 0;
  const noShowRate = appointments.length ? Math.round(noShows.length / appointments.length * 100) : 0;
  const revenue = completed.reduce((total, item) => total + item.servicePrice, 0);
  const bills = billsQuery.data ?? [];
  const billedTotal = bills.reduce((total, bill) => total + bill.total, 0);
  const collectedTotal = bills.reduce((total, bill) => total + bill.paidAmount, 0);
  const commissionByStaff = useMemo(() => {
    const totals = new Map<string, { name: string; amount: number }>();
    for (const bill of bills) {
      if (bill.appointment_id) {
        const key = bill.staffId ?? 'unassigned';
        const name = staffQuery.data?.find((member) => member.id === bill.staffId)?.name ?? 'Unassigned';
        const current = totals.get(key);
        totals.set(key, { name, amount: (current?.amount ?? 0) + bill.commission_amount });
      }
    }
    return [...totals.entries()]
      .sort((a, b) => b[1].amount - a[1].amount)
      .map(([id, value]) => ({ id, ...value }));
  }, [bills, staffQuery.data]);

  const serviceCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const appointment of appointments) counts.set(appointment.serviceName, (counts.get(appointment.serviceName) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [appointments]);
  const staffCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const appointment of appointments.filter((item) => item.status === 'completed')) {
      counts.set(appointment.staffName, (counts.get(appointment.staffName) ?? 0) + 1);
    }
    return [...(staffQuery.data ?? [])]
      .map((member) => ({ name: member.name, count: counts.get(member.name) ?? 0 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [appointments, staffQuery.data]);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - index));
    const key = localDateKey(date, timezone);
    return {
      key,
      count: appointments.filter((item) => localDateKey(new Date(item.startsAt), timezone) === key).length,
    };
  });
  const maxCount = Math.max(1, ...days.map((day) => day.count));
  const compact = width < 700;

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Reports & analytics</Text>
        <Text style={styles.subtitle}>Live summary · last 30 days ending {formatBusinessDate(new Date(), timezone)}</Text>
        {appointmentsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
          appointmentsQuery.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load reports: {appointmentsQuery.error.message}</Text> : (
            <>
              <View style={styles.metrics}>
                <Metric label={isRestaurant ? 'Reservations' : 'Bookings'} value={String(appointments.length)} />
                <Metric label="Completed" value={`${completionRate}%`} tone="navy" />
                <Metric label="Cancelled" value={`${cancellationRate}%`} tone="warning" />
                <Metric label="No-show" value={`${noShowRate}%`} tone="warning" />
              </View>
              <View style={[styles.grid, compact && styles.gridCompact]}>
                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>{isRestaurant ? 'Reservations · last 7 days' : 'Bookings · last 7 days'}</Text>
                  <View style={styles.chart}>
                    {days.map((day) => (
                      <View key={day.key} style={styles.chartColumn}>
                        <Text style={styles.chartValue}>{day.count || ''}</Text>
                        <View style={[styles.bar, { height: `${Math.max(7, day.count / maxCount * 75)}%` }]} />
                        <Text style={styles.chartLabel}>{new Intl.DateTimeFormat('en', { weekday: 'narrow', timeZone: timezone }).format(new Date(`${day.key}T12:00:00`))}</Text>
                      </View>
                    ))}
                  </View>
                  <Text style={styles.revenue}>
                    {isRestaurant
                      ? isOwner
                        ? `Bills: ₹${billedTotal.toLocaleString('en-IN')} · Payments recorded: ₹${collectedTotal.toLocaleString('en-IN')}`
                        : 'POS billing reports are available to business owners.'
                      : `Completed service value: ₹${revenue.toLocaleString('en-IN')}`}
                  </Text>
                </Card>
                <Card style={styles.card}>
                  <Text style={styles.cardTitle}>{isRestaurant ? 'Reservation requests' : 'Popular services'}</Text>
                  {isRestaurant ? (
                    <>
                      <View style={styles.statRow}><Text style={styles.statName}>Awaiting confirmation</Text><Text style={styles.statValue}>{appointments.filter((item) => item.status === 'pending').length}</Text></View>
                      <View style={styles.statRow}><Text style={styles.statName}>Confirmed</Text><Text style={styles.statValue}>{appointments.filter((item) => item.status === 'confirmed').length}</Text></View>
                    </>
                  ) : serviceCounts.length ? serviceCounts.map(([name, count]) => (
                    <View key={name} style={styles.statRow}><Text style={styles.statName} numberOfLines={1}>{name}</Text><Text style={styles.statValue}>{count}</Text></View>
                  )) : <Text style={styles.empty}>No bookings in this period.</Text>}
                </Card>
                {!isRestaurant && <Card style={styles.card}>
                  <Text style={styles.cardTitle}>Staff performance</Text>
                  {staffQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
                    staffQuery.error ? <Text style={styles.error}>{staffQuery.error.message}</Text> :
                      staffCounts.length ? staffCounts.map((member) => (
                        <View key={member.name} style={styles.statRow}><Text style={styles.statName} numberOfLines={1}>{member.name}</Text><Text style={styles.statValue}>{member.count} complete</Text></View>
                      )) : <Text style={styles.empty}>No staff records found.</Text>}
                </Card>}
                {isSalon && isOwner && <Card style={styles.card}>
                  <Text style={styles.cardTitle}>Staff commissions · last 30 days</Text>
                  {billsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
                    billsQuery.error ? <Text style={styles.error}>Could not load billing data: {billsQuery.error.message}</Text> :
                      commissionByStaff.length ? commissionByStaff.map(({ id, name, amount }) => (
                        <View key={id} style={styles.statRow}>
                          <Text style={styles.statName} numberOfLines={1}>{name}</Text>
                          <Text style={styles.statValue}>₹{amount.toLocaleString('en-IN')}</Text>
                        </View>
                      )) : <Text style={styles.empty}>Create appointment bills to see commission totals.</Text>}
                </Card>}
                {isRestaurant && isOwner && <Card style={styles.card}>
                  <Text style={styles.cardTitle}>POS sales · last 30 days</Text>
                  {billsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
                    billsQuery.error ? <Text style={styles.error}>Could not load POS sales: {billsQuery.error.message}</Text> : (
                      <>
                        <View style={styles.statRow}><Text style={styles.statName}>Billed</Text><Text style={styles.statValue}>₹{billedTotal.toLocaleString('en-IN')}</Text></View>
                        <View style={styles.statRow}><Text style={styles.statName}>Payments recorded</Text><Text style={styles.statValue}>₹{collectedTotal.toLocaleString('en-IN')}</Text></View>
                        <View style={styles.statRow}><Text style={styles.statName}>Balance due</Text><Text style={styles.statValue}>₹{Math.max(0, billedTotal - collectedTotal).toLocaleString('en-IN')}</Text></View>
                      </>
                    )}
                </Card>}
              </View>
            </>
          )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 18 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  gridCompact: { flexDirection: 'column' },
  card: { flex: 1, minWidth: 250, minHeight: 180 },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  chart: { height: 150, flexDirection: 'row', alignItems: 'flex-end', gap: 7, marginTop: 18 },
  chartColumn: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  chartValue: { color: colors.muted, fontSize: 9, height: 12 },
  bar: { width: '100%', minHeight: 3, borderRadius: 5, backgroundColor: colors.green },
  chartLabel: { color: colors.muted, fontSize: 10 },
  revenue: { color: colors.text, fontWeight: '700', marginTop: 12 },
  statRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 13, marginTop: 8 },
  statName: { flex: 1, color: colors.text, fontWeight: '700' },
  statValue: { color: colors.green, fontWeight: '800', fontSize: 12 },
  loader: { padding: 32 },
  error: { color: colors.error, marginTop: 12 },
  empty: { color: colors.muted, marginTop: 18 },
});
