import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { BusinessCategoryPicker } from '@/components/business-category-picker';
import { colors } from '@/theme';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/auth';

type BusinessProfile = {
  name: string;
  category: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pin_code: string | null;
};

export default function BusinessProfileScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const business = useAuthStore((state) => state.business);
  const businessId = business?.id;
  const [form, setForm] = useState<BusinessProfile>({ name: '', category: '', phone: '', email: '', address: '', city: '', state: '', pin_code: '' });
  const [message, setMessage] = useState('');
  const profileQuery = useQuery({
    queryKey: ['business', businessId, 'profile'],
    queryFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data, error } = await supabase.from('businesses')
        .select('name, category, phone, email, address, city, state, pin_code')
        .eq('id', businessId!).single();
      if (error) throw error;
      return data as BusinessProfile;
    },
    enabled: Boolean(businessId),
  });
  useEffect(() => {
    if (profileQuery.data) setForm(profileQuery.data);
  }, [profileQuery.data]);
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      if (!form.name.trim() || !form.category.trim()) throw new Error('Business name and category are required.');
      const { error } = await supabase.from('businesses').update({
        name: form.name.trim(),
        category: form.category.trim(),
        phone: form.phone?.trim() || null,
        email: form.email?.trim() || null,
        address: form.address?.trim() || null,
        city: form.city?.trim() || null,
        state: form.state?.trim() || null,
        pin_code: form.pin_code?.trim() || null,
        updated_at: new Date().toISOString(),
      }).eq('id', businessId!);
      if (error) throw error;
    },
    onSuccess: async () => {
      useAuthStore.getState().setContext({ business: business ? { ...business, name: form.name.trim(), category: form.category.trim() } : null });
      await queryClient.invalidateQueries({ queryKey: ['business', businessId] });
      setMessage('Business profile saved.');
    },
    onError: (error) => setMessage(error.message),
  });

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled">
        <Button label="‹  Settings" variant="secondary" onPress={() => router.replace('/(business)/(tabs)/settings')} style={styles.back} />
        <Text style={styles.title}>Business profile</Text>
        <Text style={styles.subtitle}>These details appear on your booking page.</Text>
        {profileQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
          profileQuery.error ? <Text style={styles.error}>{profileQuery.error.message}</Text> : (
            <Card>
              <Field label="Business name" value={form.name} onChangeText={(name) => setForm((value) => ({ ...value, name }))} />
              <BusinessCategoryPicker value={form.category} onChange={(category) => setForm((value) => ({ ...value, category }))} />
              <Field label="Phone" value={form.phone ?? ''} onChangeText={(phone) => setForm((value) => ({ ...value, phone }))} keyboardType="phone-pad" />
              <Field label="Email" value={form.email ?? ''} onChangeText={(email) => setForm((value) => ({ ...value, email }))} keyboardType="email-address" />
              <Field label="Address" value={form.address ?? ''} onChangeText={(address) => setForm((value) => ({ ...value, address }))} />
              <View style={styles.inputRow}>
                <Field label="City" value={form.city ?? ''} onChangeText={(city) => setForm((value) => ({ ...value, city }))} />
                <Field label="State" value={form.state ?? ''} onChangeText={(state) => setForm((value) => ({ ...value, state }))} />
              </View>
              <Field label="PIN code" value={form.pin_code ?? ''} onChangeText={(pin_code) => setForm((value) => ({ ...value, pin_code }))} keyboardType="numeric" />
              {!!message && <Text accessibilityRole="alert" style={message.endsWith('saved.') ? styles.success : styles.error}>{message}</Text>}
              <View style={styles.action}><Button label={saveMutation.isPending ? 'Saving…' : 'Save changes'} onPress={() => saveMutation.mutate()} /></View>
            </Card>
          )}
      </ScrollView>
    </Screen>
  );
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; keyboardType?: 'default' | 'phone-pad' | 'email-address' | 'numeric' }) {
  return <View style={styles.field}><Text style={styles.label}>{props.label}</Text><TextInput value={props.value} onChangeText={props.onChangeText} keyboardType={props.keyboardType ?? 'default'} autoCapitalize={props.keyboardType === 'email-address' ? 'none' : 'words'} style={styles.input} /></View>;
}

const styles = StyleSheet.create({
  back: { alignSelf: 'flex-start', marginBottom: 16 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, marginBottom: 18 },
  field: { flex: 1, minWidth: 0 },
  label: { color: colors.text, fontWeight: '700', marginTop: 12, marginBottom: 7, fontSize: 13 },
  input: { height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  inputRow: { flexDirection: 'row', gap: 10 },
  loader: { padding: 32 },
  action: { marginTop: 22 },
  error: { color: colors.error, marginTop: 12 },
  success: { color: colors.green, marginTop: 12 },
});
