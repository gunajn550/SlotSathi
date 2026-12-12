import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Screen, Card, Metric } from '@/components/ui';
import { colors } from '@/theme';
import { supabase } from '@/lib/supabase';
import { Redirect } from 'expo-router';
import { useAuthStore } from '@/store/auth';

type BusinessRow = { id: string; name: string; category: string; active: boolean; created_at: string };

export default function AdminScreen() {
  const session = useAuthStore((state) => state.session);
  const role = useAuthStore((state) => state.role);
  const loading = useAuthStore((state) => state.loading);
  const business = useAuthStore((state) => state.business);
  const overview = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const [businessesResult, businessCountResult, subscriptionsResult, paymentsResult] = await Promise.all([
        supabase.from('businesses').select('id, name, category, active, created_at').order('created_at', { ascending: false }).limit(50),
        supabase.from('businesses').select('id', { count: 'exact', head: true }),
        supabase.from('subscriptions').select('status'),
        supabase.from('payments').select('amount, status, verified_at').eq('currency', 'INR').gte('created_at', monthAgo),
      ]);
      if (businessesResult.error) throw businessesResult.error;
      if (businessCountResult.error) throw businessCountResult.error;
      if (subscriptionsResult.error) throw subscriptionsResult.error;
      if (paymentsResult.error) throw paymentsResult.error;
      const subscriptions = subscriptionsResult.data ?? [];
      const payments = paymentsResult.data ?? [];
      return {
        businesses: (businessesResult.data ?? []) as BusinessRow[],
        businessCount: businessCountResult.count ?? 0,
        activeSubscriptions: subscriptions.filter((item) => item.status === 'active').length,
        trials: subscriptions.filter((item) => item.status === 'trial').length,
        expired: subscriptions.filter((item) => item.status === 'expired').length,
        verifiedRevenue: payments
          .filter((item) => item.verified_at && ['paid', 'captured', 'succeeded'].includes(item.status))
          .reduce((sum, item) => sum + item.amount, 0),
      };
    },
    enabled: Boolean(session && role === 'admin'),
  });

  if (loading) return null;
  if (!session) return <Redirect href="/(auth)/login" />;
  if (role !== 'admin') return <Redirect href={business ? '/(business)/(tabs)/dashboard' : '/(auth)/onboarding'} />;

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.eyebrow}>SLOTSATHI PLATFORM</Text>
        <Text style={styles.title}>Administration</Text>
        <Text style={styles.subtitle}>Live platform summary from your database.</Text>
        {overview.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
          overview.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load platform data: {overview.error.message}</Text> : (
            <>
              <View style={styles.metrics}>
                <Metric label="Businesses" value={String(overview.data.businessCount)} />
                <Metric label="Active subscriptions" value={String(overview.data.activeSubscriptions)} />
                <Metric label="Trials" value={String(overview.data.trials)} tone="warning" />
                <Metric label="Expired" value={String(overview.data.expired)} tone="navy" />
              </View>
              <Card style={styles.revenue}>
                <Text style={styles.cardTitle}>Verified payments · last 30 days</Text>
                <Text style={styles.revenueAmount}>₹{overview.data.verifiedRevenue.toLocaleString('en-IN')}</Text>
              </Card>
              <Card style={styles.list}>
                <Text style={styles.cardTitle}>Recently created businesses</Text>
                {overview.data.businesses.map((item) => (
                  <View key={item.id} style={styles.row}>
                    <View style={styles.businessInfo}>
                      <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.detail}>{item.category} · {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(item.created_at))}</Text>
                    </View>
                    <Text style={[styles.status, !item.active && styles.inactive]}>{item.active ? 'Active' : 'Paused'}</Text>
                  </View>
                ))}
                {overview.data.businesses.length === 0 && <Text style={styles.detail}>No business accounts yet.</Text>}
              </Card>
            </>
          )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrow: { color: colors.green, fontWeight: '800', letterSpacing: 1, fontSize: 11 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800', marginTop: 4 },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 18 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 16 },
  revenue: { marginBottom: 16 },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  revenueAmount: { color: colors.green, fontSize: 28, fontWeight: '800', marginTop: 12 },
  list: { paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 13, gap: 10 },
  businessInfo: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontWeight: '800' },
  detail: { color: colors.muted, marginTop: 4, fontSize: 12 },
  status: { color: '#166534', backgroundColor: '#DCFCE7', borderRadius: 20, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 5, fontSize: 11, fontWeight: '800' },
  inactive: { color: colors.muted, backgroundColor: '#F1F5F9' },
  loader: { padding: 32 },
  error: { color: colors.error },
});
