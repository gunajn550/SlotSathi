import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Redirect, useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card } from '@/components/ui';
import { BusinessCategoryPicker } from '@/components/business-category-picker';
import { authErrorMessage, createBusiness, loadAuthContext } from '@/lib/auth';
import { colors } from '@/theme';
import { useAuthStore } from '@/store/auth';

export default function OnboardingScreen() {
  const router = useRouter();
  const session = useAuthStore((state) => state.session);
  const business = useAuthStore((state) => state.business);
  const metadata = session?.user.user_metadata ?? {};
  const initialName = typeof metadata.business_name === 'string' ? metadata.business_name : '';
  const initialCategory = typeof metadata.business_category === 'string' ? metadata.business_category : 'Salon & Beauty';
  const initialPhone = typeof metadata.phone === 'string' ? metadata.phone : '';
  const initialCity = typeof metadata.city === 'string' ? metadata.city : '';
  const canFinishFromSignup = Boolean(initialName.trim() && initialCategory.trim());
  const autoSetupStarted = useRef(false);
  const [businessCreated, setBusinessCreated] = useState(false);
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState(initialCategory);
  const [phone, setPhone] = useState(initialPhone);
  const [city, setCity] = useState(initialCity);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(canFinishFromSignup);

  const finishSetup = useCallback(async (input: { name: string; category: string; phone: string; city: string }) => {
    if (!session) {
      router.replace('/(auth)/login');
      return;
    }
    setMessage('');
    setBusy(true);
    let created = businessCreated;
    try {
      if (!created) {
        await createBusiness(input);
        created = true;
        setBusinessCreated(true);
      }
      await loadAuthContext(session!);
      router.replace('/(business)/(tabs)/dashboard');
    } catch (error) {
      if (!created) {
        try {
          await loadAuthContext(session!);
          if (useAuthStore.getState().business) {
            router.replace('/(business)/(tabs)/dashboard');
            return;
          }
        } catch (contextError) {
          setMessage(authErrorMessage(contextError));
          setBusy(false);
          return;
        }
      }
      setMessage(created
        ? 'Your business was created, but setup could not finish. Press Continue to retry loading it.'
        : authErrorMessage(error));
      setBusy(false);
    }
  }, [businessCreated, router, session]);

  useEffect(() => {
    if (!session || business || !canFinishFromSignup || autoSetupStarted.current) return;
    autoSetupStarted.current = true;
    void finishSetup({ name: initialName, category: initialCategory, phone: initialPhone, city: initialCity });
  }, [business, canFinishFromSignup, finishSetup, initialCategory, initialCity, initialName, initialPhone, session]);

  if (!session) return <Redirect href="/(auth)/login" />;
  if (business) return <Redirect href="/(business)/(tabs)/dashboard" />;

  if (busy && canFinishFromSignup) {
    return (
      <View style={styles.page}>
        <Card style={styles.card}>
          <ActivityIndicator color={colors.green} size="large" />
          <Text style={styles.subtitle}>Finishing setup with the business details you already entered…</Text>
        </Card>
      </View>
    );
  }

  const submit = async () => {
    if (!name.trim()) {
      setMessage('Enter your business name to continue.');
      return;
    }
    await finishSetup({ name, category, phone, city });
  };

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card style={styles.card}>
        <Text style={styles.brand}>SLOTSATHI SETUP</Text>
        <Text style={styles.title}>Set up your business</Text>
        <Text style={styles.subtitle}>You’re signed in. Add the details customers will see.</Text>
        <Field label="Business name" value={name} onChangeText={setName} placeholder="Business name" />
        <BusinessCategoryPicker value={category} onChange={setCategory} />
        <Field label="Phone (optional)" value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" />
        <Field label="City (optional)" value={city} onChangeText={setCity} placeholder="City" />
        {!!message && <Text accessibilityRole="alert" style={styles.message}>{message}</Text>}
        <View style={styles.action}><Button label={busy ? 'Saving…' : 'Continue'} onPress={submit} /></View>
      </Card>
    </ScrollView>
  );
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string }) {
  return (
    <View>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput value={props.value} onChangeText={props.onChangeText} placeholder={props.placeholder} style={styles.input} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { width: '100%', maxWidth: 460, padding: 24 },
  brand: { color: colors.green, fontSize: 12, fontWeight: '800', letterSpacing: 1, marginBottom: 18 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 8, marginBottom: 14, lineHeight: 20 },
  label: { color: colors.text, fontWeight: '700', marginTop: 12, marginBottom: 8 },
  input: { height: 50, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 14, backgroundColor: '#fff' },
  action: { marginTop: 24 },
  message: { color: colors.error, marginTop: 14, lineHeight: 20 },
});
