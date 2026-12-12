import React, { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Screen, Card } from '@/components/ui';
import { colors } from '@/theme';
import { listAppointments, listCustomers } from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';
import { formatBusinessDate } from '@/utils/date';

export default function CustomersScreen() {
  const business = useAuthStore((state) => state.business);
  const businessId = business?.id;
  const timezone = business?.timezone ?? 'Asia/Kolkata';
  const [search, setSearch] = useState('');
  const customersQuery = useQuery({
    queryKey: ['business', businessId, 'customers'],
    queryFn: () => listCustomers(businessId!, ''),
    enabled: Boolean(businessId),
  });
  const appointmentsQuery = useQuery({
    queryKey: ['business', businessId, 'appointments', 'customer-history'],
    queryFn: () => listAppointments(businessId!),
    enabled: Boolean(businessId),
  });
  const customers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (customersQuery.data ?? [])
      .filter((customer) => !term || `${customer.name} ${customer.phone ?? ''} ${customer.email ?? ''}`.toLowerCase().includes(term))
      .map((customer) => {
        const history = (appointmentsQuery.data ?? [])
          .filter((appointment) => appointment.customerId === customer.id)
          .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
        return { ...customer, appointmentCount: history.length, lastAppointment: history[0]?.startsAt };
      });
  }, [appointmentsQuery.data, customersQuery.data, search]);

  return (
    <Screen>
      <Text style={styles.title}>Customers</Text>
      <Text style={styles.subtitle}>Customer details and booking history.</Text>
      <TextInput value={search} onChangeText={setSearch} placeholder="Search name, phone or email" style={styles.search} autoCapitalize="none" />
      {customersQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
        customersQuery.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load customers: {customersQuery.error.message}</Text> :
          customers.length ? (
            <ScrollView showsVerticalScrollIndicator={false}>
              {customers.map((customer) => (
                <Card key={customer.id} style={styles.row}>
                  <View style={styles.avatar}><Text style={styles.initial}>{customer.name.charAt(0).toUpperCase()}</Text></View>
                  <View style={styles.customerInfo}>
                    <Text style={styles.name} numberOfLines={1}>{customer.name}</Text>
                    <Text style={styles.detail}>{customer.phone || customer.email || 'No contact details'}</Text>
                    <Text style={styles.history}>{customer.appointmentCount} appointments · {customer.lastAppointment ? `Last ${formatBusinessDate(customer.lastAppointment, timezone)}` : 'No booking history'}</Text>
                  </View>
                </Card>
              ))}
            </ScrollView>
          ) : <Text style={styles.empty}>{search ? 'No customers match your search.' : 'Customers appear here after their first booking.'}</Text>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 16 },
  search: { height: 50, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: '#fff', paddingHorizontal: 14, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' },
  initial: { color: colors.navy, fontWeight: '800', fontSize: 17 },
  customerInfo: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontWeight: '800' },
  detail: { color: colors.muted, marginTop: 4 },
  history: { color: colors.green, fontWeight: '700', fontSize: 11, marginTop: 6 },
  loader: { padding: 32 },
  error: { color: colors.error, marginTop: 12 },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 36 },
});
