import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '@/theme';
import { Button, Card } from '@/components/ui';
import { BusinessCategoryPicker } from '@/components/business-category-picker';
import { authErrorMessage } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function RegisterScreen() {
  const router = useRouter();
  const [businessName, setBusinessName] = useState('');
  const [fullName, setFullName] = useState('');
  const [category, setCategory] = useState('Salon & Beauty');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const register = async () => {
    setMessage('');
    if (!supabase) {
      setMessage('Connect a Supabase project first. Add its URL and anon key to your local .env file.');
      return;
    }
    if (!businessName.trim() || !fullName.trim() || !email.trim() || password.length < 8) {
      setMessage('Enter your name, business name, valid email, and a password of at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: {
          full_name: fullName.trim(),
          business_name: businessName.trim(),
          business_category: category,
          phone: phone.trim(),
          city: city.trim(),
        } },
      });
      if (error) throw error;
      if (!data.session) {
        setMessage('Account created. Verify your email, then sign in; we’ll finish setting up your business with the details you entered.');
        return;
      }
      router.replace('/(auth)/onboarding');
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
        <Text style={styles.title}>Create your account</Text>
        <Text style={styles.subtitle}>Start with your business profile.</Text>
        <Field label="Your name" value={fullName} onChangeText={setFullName} placeholder="Full name" />
        <Field label="Business name" value={businessName} onChangeText={setBusinessName} placeholder="Business name" />
        <BusinessCategoryPicker value={category} onChange={setCategory} />
        <Field label="Email address" value={email} onChangeText={setEmail} placeholder="you@business.com" keyboardType="email-address" />
        <Field label="Phone number (optional)" value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" />
        <Field label="City (optional)" value={city} onChangeText={setCity} placeholder="City" />
        <Field label="Password" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry />
        {!!message && <Text accessibilityRole="alert" style={styles.message}>{message}</Text>}
        <View style={styles.action}><Button label={busy ? 'Creating account…' : 'Create account'} onPress={register} /></View>
        <Pressable onPress={() => router.push('/(auth)/login')}>
          <Text style={styles.link}>Already have an account? Sign in</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; keyboardType?: 'email-address' | 'phone-pad' | 'default'; secureTextEntry?: boolean }) {
  const { label, ...inputProps } = props;
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput {...inputProps} style={styles.input} autoCapitalize={props.keyboardType === 'email-address' ? 'none' : 'words'} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 440, padding: 24 },
  brand: { color: colors.green, fontSize: 15, fontWeight: '800', marginBottom: 24 },
  title: { color: colors.text, fontSize: 30, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 8, marginBottom: 16 },
  label: { color: colors.text, fontWeight: '700', marginTop: 12, marginBottom: 8 },
  input: { height: 50, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 14, backgroundColor: '#fff' },
  action: { marginTop: 24 },
  link: { color: colors.green, textAlign: 'center', fontWeight: '700', marginTop: 20 },
  message: { color: colors.error, marginTop: 14, lineHeight: 20 },
});
