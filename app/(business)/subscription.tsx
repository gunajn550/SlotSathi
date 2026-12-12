import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';
import { formatBusinessDate } from '@/utils/date';

type Plan = { id: string; name: string; price_monthly: number; appointment_limit: number | null; staff_limit: number | null };
type Subscription = {
  status: string;
  starts_at: string;
  ends_at: string | null;
  plans: { name: string; price_monthly: number } | null;
};
type Payment = { id: string; amount: number; currency: string; status: string; created_at: string };

export default function SubscriptionScreen() {
  const router = useRouter();
  const business = useAuthStore((state) => state.business);
  const businessId = business?.id;
  const timezone = business?.timezone ?? 'Asia/Kolkata';
  const billingQuery = useQuery({
    queryKey: ['business', businessId, 'billing'],
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const [plansResult, subscriptionResult, paymentsResult] = await Promise.all([
        supabase.from('plans').select('id, name, price_monthly, appointment_limit, staff_limit').eq('active', true).order('price_monthly'),
        supabase.from('subscriptions').select('status, starts_at, ends_at, plans(name, price_monthly)').eq('business_id', businessId!).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('payments').select('id, amount, currency, status, created_at').eq('business_id', businessId!).order('created_at', { ascending: false }).limit(20),
      ]);
      if (plansResult.error) throw plansResult.error;
      if (subscriptionResult.error) throw subscriptionResult.error;
      if (paymentsResult.error) throw paymentsResult.error;
      return {
        plans: (plansResult.data ?? []) as Plan[],
        subscription: subscriptionResult.data as Subscription | null,
        payments: (paymentsResult.data ?? []) as Payment[],
      };
    },
    enabled: Boolean(businessId),
  });

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Button label="‹  Settings" variant="secondary" onPress={() => router.replace('/(business)/(tabs)/settings')} style={styles.back} />
        <Text style={styles.title}>Subscription & billing</Text>
        <Text style={styles.subtitle}>{business?.name ?? 'Your business'}</Text>
        {billingQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
          billingQuery.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load billing: {billingQuery.error.message}</Text> : (
            <>
              <Card style={styles.currentCard}>
                <Text style={styles.cardLabel}>CURRENT PLAN</Text>
                <Text style={styles.currentPlanName}>{billingQuery.data.subscription?.plans?.name ?? 'No plan assigned'}</Text>
                <Text style={styles.currentStatus}>Status: {billingQuery.data.subscription?.status ?? 'not subscribed'}</Text>
                {billingQuery.data.subscription?.ends_at && (
                  <Text style={styles.currentStatus}>Ends {formatBusinessDate(billingQuery.data.subscription.ends_at, timezone, { year: 'numeric' })}</Text>
                )}
              </Card>
              <Text style={styles.section}>Available plans</Text>
              {billingQuery.data.plans.map((plan) => (
                <Card key={plan.id} style={styles.planCard}>
                  <View style={styles.planHeader}>
                    <Text style={styles.availablePlanName}>{plan.name}</Text>
                    <Text style={styles.price}>{plan.price_monthly === 0 ? 'Free' : `₹${plan.price_monthly}/mo`}</Text>
                  </View>
                  <Text style={styles.status}>{plan.appointment_limit === null ? 'Higher appointment allowance' : `${plan.appointment_limit} appointments`}</Text>
                  <Text style={styles.status}>{plan.staff_limit === null ? 'Multiple staff' : `${plan.staff_limit} staff member${plan.staff_limit === 1 ? '' : 's'}`}</Text>
                </Card>
              ))}
              <Card style={styles.notice}>
                <Text style={styles.noticeTitle}>Payments are not connected yet</Text>
                <Text style={styles.status}>Plans and current subscription status are loaded from your database. Upgrade or renewal will be enabled once a server-verified payment provider is configured.</Text>
              </Card>
              <Text style={styles.section}>Billing history</Text>
              {billingQuery.data.payments.length ? billingQuery.data.payments.map((payment) => (
                <View key={payment.id} style={styles.paymentRow}>
                  <View style={{ flex: 1 }}><Text style={styles.paymentDate}>{formatBusinessDate(payment.created_at, timezone, { year: 'numeric' })}</Text><Text style={styles.status}>{payment.status}</Text></View>
                  <Text style={styles.price}>{payment.currency} {payment.amount.toLocaleString('en-IN')}</Text>
                </View>
              )) : <Text style={styles.empty}>No payment records yet.</Text>}
            </>
          )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', marginBottom: 16 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 18 },
  cardLabel: { color: '#A8B8D3', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  currentPlanName: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginTop: 6 },
  currentStatus: { color: '#C9D3E6', marginTop: 7, fontSize: 13 },
  availablePlanName: { color: colors.text, fontSize: 18, fontWeight: '800' },
  status: { color: colors.muted, marginTop: 7, fontSize: 13, lineHeight: 19 },
  currentCard: { backgroundColor: colors.navy, borderColor: colors.navy, marginBottom: 20 },
  section: { color: colors.text, fontSize: 18, fontWeight: '800', marginVertical: 12 },
  planCard: { marginBottom: 10 },
  planHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  price: { color: colors.green, fontWeight: '800' },
  notice: { marginTop: 10, backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  noticeTitle: { color: '#854D0E', fontWeight: '800' },
  paymentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 12 },
  paymentDate: { color: colors.text, fontWeight: '700' },
  loader: { padding: 32 },
  error: { color: colors.error },
  empty: { color: colors.muted, paddingVertical: 18 },
});
