import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '@/theme';
import { Button, Card } from '@/components/ui';
import { authErrorMessage, loadAuthContext } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const signIn = async () => {
    setMessage('');
    if (!supabase) {
      setMessage('Connect a Supabase project first. Add its URL and anon key to your local .env file.');
      return;
    }
    if (!email.trim() || !password) {
      setMessage('Enter your email and password.');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      await loadAuthContext(data.session);
      const { business, role } = useAuthStore.getState();
      if (role === 'admin') router.replace('/(admin)');
      else if (business) router.replace('/(business)/(tabs)/dashboard');
      else router.replace('/(auth)/onboarding');
    } catch (error) {
      setMessage(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card style={styles.card}>
        <Text style={styles.brand}>SlotSathi</Text>
        <Text style={styles.title}>Welcome back</Text>
        <Text style={styles.subtitle}>Sign in to manage your business.</Text>
        <Text style={styles.label}>Email address</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="you@business.com" style={styles.input} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
        <Text style={styles.label}>Password</Text>
        <TextInput value={password} onChangeText={setPassword} placeholder="Enter your password" style={styles.input} secureTextEntry autoComplete="current-password" />
        {!!message && <Text accessibilityRole="alert" style={styles.message}>{message}</Text>}
        <View style={styles.action}><Button label={busy ? 'Signing in…' : 'Sign in'} onPress={signIn} /></View>
        <Pressable onPress={() => router.push('/(auth)/register')}>
          <Text style={styles.link}>New to SlotSathi? Create an account</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 440, padding: 24 },
  brand: { color: colors.green, fontSize: 15, fontWeight: '800', marginBottom: 24 },
  title: { color: colors.text, fontSize: 30, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 8, marginBottom: 24 },
  label: { color: colors.text, fontWeight: '700', marginTop: 12, marginBottom: 8 },
  input: { height: 50, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 14, backgroundColor: '#fff' },
  action: { marginTop: 24 },
  link: { color: colors.green, textAlign: 'center', fontWeight: '700', marginTop: 20 },
  message: { color: colors.error, marginTop: 14, lineHeight: 20 },
});
