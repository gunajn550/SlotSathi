import React from 'react';
import { Stack } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { loadAuthContext } from '@/lib/auth';
import { useAuthStore } from '@/store/auth';
import { colors } from '@/theme';

const queryClient = new QueryClient();

export default function RootLayout() {
  const loading = useAuthStore((state) => state.loading);

  useEffect(() => {
    if (!supabase) {
      useAuthStore.getState().setContext({ loading: false });
      return;
    }
    let active = true;
    const hydrate = async (session: Parameters<typeof loadAuthContext>[0]) => {
      try {
        await loadAuthContext(session);
      } catch {
        if (active) useAuthStore.getState().setContext({ loading: false });
      }
    };
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        useAuthStore.getState().setContext({ loading: false, error: error.message });
        return;
      }
      if (active) void hydrate(data.session);
    }).catch((error: unknown) => {
      if (active) useAuthStore.getState().setContext({
        loading: false,
        error: error instanceof Error ? error.message : 'Unable to restore your sign-in session.',
      });
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setTimeout(() => { if (active) void hydrate(session); }, 0);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          {loading ? (
            <View style={styles.loading}><ActivityIndicator size="large" color={colors.green} /></View>
          ) : (
            <Stack screenOptions={{ headerShown: false }} />
          )}
        </SafeAreaView>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
});
