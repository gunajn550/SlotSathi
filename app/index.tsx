import React, { useEffect } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CalendarCheck, CheckCircle2 } from 'lucide-react-native';
import { colors } from '@/theme';
import { Button, Card } from '@/components/ui';
import { useAuthStore } from '@/store/auth';
import { loadAuthContext } from '@/lib/auth';

export default function WelcomeScreen() {
  const router = useRouter();
  const loading = useAuthStore((state) => state.loading);
  const session = useAuthStore((state) => state.session);
  const business = useAuthStore((state) => state.business);
  const role = useAuthStore((state) => state.role);
  const authError = useAuthStore((state) => state.error);
  const { width } = useWindowDimensions();
  const compact = width < 760;
  const retryAuth = () => {
    if (!session) return;
    void loadAuthContext(session).catch((error: unknown) => {
      useAuthStore.getState().setContext({
        error: error instanceof Error ? error.message : 'Unable to load your account.',
        loading: false,
      });
    });
  };

  useEffect(() => {
    if (!loading && session && !authError) {
      router.replace(role === 'admin' ? '/(admin)' : business ? '/(business)/(tabs)/dashboard' : '/(auth)/onboarding');
    }
  }, [authError, business, loading, role, router, session]);

  if (authError && session) {
    return (
      <View style={styles.authError}>
        <Text style={styles.authErrorTitle}>Could not load your account</Text>
        <Text style={styles.authErrorMessage}>{authError}</Text>
        <Button label="Try again" onPress={retryAuth} />
      </View>
    );
  }

  if (loading || session) {
    return <View style={styles.loading}><ActivityIndicator size="large" color={colors.green} /></View>;
  }

  return (
    <ScrollView contentContainerStyle={[styles.page, compact && styles.pageCompact]}>
      <View style={[styles.hero, compact && styles.heroCompact]}>
        <View style={styles.brand}>
          <View style={styles.brandMark}><CalendarCheck color="#fff" size={20} /></View>
          <Text style={styles.brandName}>SlotSathi</Text>
        </View>
        <View style={[styles.copy, compact && styles.copyCompact]}>
          <Text style={styles.eyebrow}>BUSINESS APPOINTMENT PLATFORM</Text>
          <Text style={[styles.title, compact && styles.titleCompact]}>Grow your business.{'\n'}Serve on time.</Text>
          <Text style={styles.subtitle}>Bookings, staff, queues and performance—all in one beautifully simple workspace.</Text>
          <View style={[styles.actions, compact && styles.actionsCompact]}>
            <Button label="Get started" variant="accent" onPress={() => router.push('/(auth)/register')} />
            <Button label="Sign in" variant="secondary" onPress={() => router.push('/(auth)/login')} />
          </View>
        </View>
      </View>
      <View style={[styles.preview, compact && styles.previewCompact]}>
        <Card style={styles.previewCard}>
          <Text style={styles.previewTitle}>Your business, in sync</Text>
          {[
            'Manage appointments and customers',
            'Set services, staff and opening hours',
            'Let customers book online around the clock',
          ].map((item) => (
            <View key={item} style={styles.previewRow}>
              <CheckCircle2 size={20} color={colors.green} />
              <Text style={styles.previewName}>{item}</Text>
            </View>
          ))}
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, flexDirection: 'row', backgroundColor: colors.background },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  authError: { flex: 1, justifyContent: 'center', gap: 14, padding: 24, backgroundColor: colors.background },
  authErrorTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
  authErrorMessage: { color: colors.error, lineHeight: 21 },
  pageCompact: { flexDirection: 'column' },
  hero: { flex: 1.05, backgroundColor: colors.navy, padding: 48, justifyContent: 'space-between' },
  heroCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', height: 560, padding: 24, justifyContent: 'flex-start' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 38, height: 38, borderRadius: 10, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  brandName: { color: '#fff', fontSize: 22, fontWeight: '800' },
  copy: { maxWidth: 580, marginBottom: 64 },
  copyCompact: { marginTop: 64, marginBottom: 12 },
  eyebrow: { color: '#74D7AF', fontSize: 12, fontWeight: '800', letterSpacing: 1.4, marginBottom: 16 },
  title: { color: '#fff', fontSize: 52, lineHeight: 58, fontWeight: '800', letterSpacing: -1.5 },
  titleCompact: { fontSize: 38, lineHeight: 44, letterSpacing: -0.8 },
  subtitle: { color: '#C9D3E6', fontSize: 18, lineHeight: 28, marginTop: 18, maxWidth: 520 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 32 },
  actionsCompact: { flexDirection: 'column', marginTop: 24 },
  preview: { flex: 0.95, alignItems: 'center', justifyContent: 'center', padding: 48 },
  previewCompact: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', padding: 20 },
  previewCard: { width: '100%', maxWidth: 520, padding: 20, gap: 8 },
  previewTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 12 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 16 },
  previewName: { color: colors.text, fontWeight: '700', flex: 1 },
});
