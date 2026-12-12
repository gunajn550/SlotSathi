import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useAuthStore } from '@/store/auth';
import { useBusinessRealtime } from '@/hooks/useBusinessRealtime';

export default function BusinessLayout() {
  const session = useAuthStore((state) => state.session);
  const business = useAuthStore((state) => state.business);
  const loading = useAuthStore((state) => state.loading);
  const role = useAuthStore((state) => state.role);

  useBusinessRealtime(business?.id);

  if (loading) return null;
  if (!session) return <Redirect href="/(auth)/login" />;
  if (role === 'admin') return <Redirect href="/(admin)" />;
  if (!business) return <Redirect href="/(auth)/onboarding" />;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    </Stack>
  );
}
