import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, LogOut } from 'lucide-react-native';
import { Screen, Card } from '@/components/ui';
import { colors } from '@/theme';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';

const sections = [
  { title: 'Business profile', detail: 'Name, contact and location', route: '/(business)/business-profile' },
  { title: 'Business hours & holidays', detail: 'Opening schedule and closed dates', route: '/(business)/business-hours' },
  { title: 'Booking policies & notifications', detail: 'Booking rules and notification preferences', route: '/(business)/booking-settings' },
  { title: 'Public booking page', detail: 'Preview the page customers can open', route: 'booking' },
  { title: 'Subscription', detail: 'Plan, trial and billing status', route: '/(business)/subscription' },
] as const;

export default function SettingsScreen() {
  const router = useRouter();
  const business = useAuthStore((state) => state.business);
  const [message, setMessage] = useState('');

  const open = (route: (typeof sections)[number]['route']) => {
    if (route === 'booking') {
      if (business?.slug) router.push({ pathname: '/book/[business]', params: { business: business.slug } });
      return;
    }
    router.push(route);
  };

  const signOut = async () => {
    setMessage('');
    if (!supabase) {
      setMessage('Supabase is not configured.');
      return;
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      setMessage(error.message);
      return;
    }
    router.replace('/');
  };

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>{business?.name ?? 'Your business'} · Manage your workspace.</Text>
        <Card style={styles.list}>
          {sections.map((section) => (
            <Pressable key={section.title} onPress={() => open(section.route)} style={styles.row}>
              <View style={styles.rowText}><Text style={styles.name}>{section.title}</Text><Text style={styles.detail}>{section.detail}</Text></View>
              <ChevronRight size={18} color={colors.muted} />
            </Pressable>
          ))}
          <Pressable onPress={signOut} style={styles.row}>
            <View style={styles.rowText}><Text style={styles.signOut}>Sign out</Text><Text style={styles.detail}>End this session on this device.</Text></View>
            <LogOut size={18} color={colors.error} />
          </Pressable>
        </Card>
        {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 18 },
  list: { paddingVertical: 0 },
  row: { minHeight: 70, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 13, gap: 12 },
  rowText: { flex: 1 },
  name: { color: colors.text, fontWeight: '700' },
  detail: { color: colors.muted, marginTop: 4, fontSize: 12 },
  signOut: { color: colors.error, fontWeight: '700' },
  error: { color: colors.error, marginTop: 12 },
});
