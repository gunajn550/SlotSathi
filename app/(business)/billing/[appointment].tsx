import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import {
  createAppointmentBill,
  getBusinessBill,
  listAppointments,
  listBillPayments,
  recordBillPayment,
  type BillPaymentRecord,
} from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';

type PaymentMethod = BillPaymentRecord['method'];

export default function AppointmentBillingScreen() {
  const { appointment: appointmentParam } = useLocalSearchParams<{ appointment: string }>();
  const appointmentId = String(appointmentParam ?? '');
  const router = useRouter();
  const queryClient = useQueryClient();
  const business = useAuthStore((state) => state.business);
  const role = useAuthStore((state) => state.role);
  const isOwner = role === 'owner';
  const businessId = business?.id;
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [reference, setReference] = useState('');
  const [message, setMessage] = useState('');

  const appointmentQuery = useQuery({
    queryKey: ['business', businessId, 'appointments', 'billing'],
    queryFn: () => listAppointments(businessId!),
    enabled: Boolean(businessId && isOwner),
  });
  const billQuery = useQuery({
    queryKey: ['business', businessId, 'bill', 'appointment', appointmentId],
    queryFn: () => getBusinessBill({ businessId: businessId!, appointmentId }),
    enabled: Boolean(businessId && isOwner && appointmentId),
  });
  const paymentsQuery = useQuery({
    queryKey: ['business', businessId, 'bill-payments', billQuery.data?.id],
    queryFn: () => listBillPayments(businessId!, billQuery.data!.id),
    enabled: Boolean(businessId && isOwner && billQuery.data?.id),
  });
  const appointment = appointmentQuery.data?.find((item) => item.id === appointmentId);
  const paid = useMemo(
    () => (paymentsQuery.data ?? []).reduce((total, payment) => total + payment.amount, 0),
    [paymentsQuery.data],
  );
  const due = Math.max(0, (billQuery.data?.total ?? 0) - paid);

  useEffect(() => {
    if (due > 0) setAmount(String(due));
  }, [due]);

  const createBillMutation = useMutation({
    mutationFn: () => createAppointmentBill({ businessId: businessId!, appointmentId }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['business', businessId, 'bill', 'appointment', appointmentId] });
      setMessage('');
    },
    onError: (error) => setMessage(error.message),
  });
  const paymentMutation = useMutation({
    mutationFn: () => {
      const parsedAmount = Number(amount);
      if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
        throw new Error('Enter a whole-number payment amount greater than zero.');
      }
      if (parsedAmount > due) throw new Error('Payment cannot exceed the remaining balance.');
      return recordBillPayment({
        businessId: businessId!,
        billId: billQuery.data!.id,
        amount: parsedAmount,
        method,
        reference,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'bill-payments', billQuery.data?.id] }),
        queryClient.invalidateQueries({ queryKey: ['business', businessId, 'bill', 'appointment', appointmentId] }),
      ]);
      setReference('');
      setMessage('');
    },
    onError: (error) => setMessage(error.message),
  });

  if (!isOwner) {
    return <Screen><Text style={styles.error}>Only the business owner can create bills or record payments.</Text></Screen>;
  }
  if (appointmentQuery.isPending || billQuery.isPending) {
    return <Screen><ActivityIndicator color={colors.green} style={styles.loader} /></Screen>;
  }
  if (appointmentQuery.error || billQuery.error) {
    return <Screen><Text accessibilityRole="alert" style={styles.error}>{appointmentQuery.error?.message ?? billQuery.error?.message}</Text></Screen>;
  }
  if (!appointment) {
    return <Screen><Text style={styles.error}>Appointment not found.</Text></Screen>;
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Appointment bill</Text>
        <Text style={styles.subtitle}>{appointment.customerName} · {appointment.serviceName} · {appointment.staffName}</Text>
        <Card style={styles.card}>
          <Text style={styles.lineLabel}>Service value</Text>
          <Text style={styles.total}>₹{appointment.servicePrice.toLocaleString('en-IN')}</Text>
          {appointment.status !== 'completed' ? (
            <Text style={styles.hint}>Complete the appointment before creating a bill.</Text>
          ) : !billQuery.data ? (
            <Button
              label={createBillMutation.isPending ? 'Creating bill…' : 'Create bill'}
              onPress={() => { setMessage(''); createBillMutation.mutate(); }}
            />
          ) : (
            <>
              <View style={styles.divider} />
              <View style={styles.summaryRow}><Text style={styles.lineLabel}>Total</Text><Text style={styles.summaryValue}>₹{billQuery.data.total.toLocaleString('en-IN')}</Text></View>
              <View style={styles.summaryRow}><Text style={styles.lineLabel}>Paid</Text><Text style={styles.summaryValue}>₹{paid.toLocaleString('en-IN')}</Text></View>
              <View style={styles.summaryRow}><Text style={styles.lineLabel}>Balance</Text><Text style={styles.balance}>₹{due.toLocaleString('en-IN')}</Text></View>
              <View style={styles.summaryRow}><Text style={styles.lineLabel}>Staff commission ({billQuery.data.commission_percent}%)</Text><Text style={styles.summaryValue}>₹{billQuery.data.commission_amount.toLocaleString('en-IN')}</Text></View>
              {paymentsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
                paymentsQuery.error ? <Text style={styles.error}>Could not load payments: {paymentsQuery.error.message}</Text> :
                  paymentsQuery.data?.map((payment) => (
                    <Text key={payment.id} style={styles.paymentRow}>
                      {payment.method.toUpperCase()} · ₹{payment.amount.toLocaleString('en-IN')} · {new Date(payment.received_at).toLocaleString('en-IN')}
                    </Text>
                  ))}
              {due > 0 ? (
                <>
                  <Text style={styles.section}>Record payment</Text>
                  <TextInput value={amount} onChangeText={setAmount} placeholder="Amount in ₹" keyboardType="numeric" style={styles.input} />
                  <View style={styles.methods}>
                    {(['cash', 'upi', 'card', 'other'] as const).map((value) => (
                      <Pressable key={value} onPress={() => setMethod(value)} style={[styles.method, method === value && styles.methodActive]}>
                        <Text style={[styles.methodText, method === value && styles.methodTextActive]}>{value.toUpperCase()}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput value={reference} onChangeText={setReference} placeholder="Reference (optional)" style={styles.input} />
                  <Button
                    label={paymentMutation.isPending ? 'Saving payment…' : 'Record payment'}
                    onPress={() => { setMessage(''); paymentMutation.mutate(); }}
                  />
                </>
              ) : <Text style={styles.paid}>Bill paid in full.</Text>}
            </>
          )}
          {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
          {!!paymentsQuery.error && <Text accessibilityRole="alert" style={styles.error}>{paymentsQuery.error.message}</Text>}
        </Card>
        <Button label="Back to appointments" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: -8 },
  card: { gap: 12 },
  lineLabel: { color: colors.muted, fontWeight: '700' },
  total: { color: colors.text, fontSize: 30, fontWeight: '800' },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  summaryValue: { color: colors.text, fontWeight: '800' },
  balance: { color: colors.green, fontWeight: '800' },
  section: { color: colors.text, fontWeight: '800', fontSize: 16, marginTop: 8 },
  input: { height: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  method: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, borderWidth: 1, borderColor: colors.border },
  methodActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  methodText: { color: colors.muted, fontWeight: '800', fontSize: 11 },
  methodTextActive: { color: '#fff' },
  paymentRow: { color: colors.muted, fontSize: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  paid: { color: colors.green, fontWeight: '800', marginTop: 8 },
  hint: { color: colors.muted, lineHeight: 20 },
  loader: { padding: 32 },
  error: { color: colors.error, marginVertical: 8 },
});
