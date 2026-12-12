import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import { listServices, saveService, type ServiceRecord } from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';
import { getBusinessCategory, getCategoryCopy } from '@/utils/business-category';

export default function ServicesScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const returnToAppointment = from === 'appointment';
  const business = useAuthStore((state) => state.business);
  const categoryCopy = getCategoryCopy(business?.category);
  const isRestaurant = getBusinessCategory(business?.category) === 'Restaurant/Cafe';
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const compact = width < 520;
  const [formOpen, setFormOpen] = useState(returnToAppointment);
  const [editing, setEditing] = useState<ServiceRecord | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [duration, setDuration] = useState('');
  const [active, setActive] = useState(true);
  const [online, setOnline] = useState(true);
  const [validationError, setValidationError] = useState('');
  const businessId = business?.id;
  const queryKey = ['business', businessId, 'services'];
  const servicesQuery = useQuery({
    queryKey,
    queryFn: () => listServices(businessId!),
    enabled: Boolean(businessId),
  });
  const saveMutation = useMutation({
    mutationFn: () => {
      const parsedPrice = Number(price);
      const parsedDuration = isRestaurant ? 15 : Number(duration);
      if (!name.trim() || !Number.isInteger(parsedPrice) || parsedPrice < 0 || (!isRestaurant && (!Number.isInteger(parsedDuration) || parsedDuration < 5))) {
        throw new Error(`Enter a ${categoryCopy.collectionSingular} name, a non-negative whole-number price${isRestaurant ? '.' : ', and a duration of at least 5 minutes.'}`);
      }
      return saveService({
        id: editing?.id,
        businessId: businessId!,
        name,
        category,
        price: parsedPrice,
        duration: parsedDuration,
        active,
        onlineBooking: online,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      setFormOpen(false);
      setEditing(null);
      setName('');
      setCategory('');
      setPrice('');
      setDuration(isRestaurant ? '15' : '');
      setValidationError('');
      if (returnToAppointment) router.back();
    },
    onError: (error) => setValidationError(error.message),
  });

  const openNew = () => {
    setEditing(null);
    setName('');
    setCategory('');
    setPrice('');
    setDuration(isRestaurant ? '15' : '');
    setActive(true);
    setOnline(true);
    setValidationError('');
    setFormOpen(true);
  };
  const openEdit = (service: ServiceRecord) => {
    setEditing(service);
    setName(service.name);
    setCategory(service.category ?? '');
    setPrice(String(service.price));
    setDuration(String(service.duration_minutes));
    setActive(service.active);
    setOnline(service.online_booking_enabled);
    setValidationError('');
    setFormOpen(true);
  };

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={[styles.header, compact && styles.headerCompact]}>
          <View><Text style={styles.title}>{categoryCopy.collectionPlural}</Text><Text style={styles.subtitle}>{isRestaurant ? 'Manage dishes, prices and menu categories.' : `Manage ${categoryCopy.collectionPlural.toLowerCase()}, pricing, duration and online booking.`}</Text></View>
          <Button label={`＋  Add ${categoryCopy.collectionSingular}`} onPress={openNew} style={compact ? styles.fullButton : undefined} />
        </View>
        {formOpen && (
          <Card style={styles.form}>
            <Text style={styles.formTitle}>{editing ? `Edit ${categoryCopy.collectionSingular}` : `New ${categoryCopy.collectionSingular}`}</Text>
            <Field label={isRestaurant ? 'Menu item name' : `${categoryCopy.collectionSingular[0].toUpperCase()}${categoryCopy.collectionSingular.slice(1)} name`} value={name} onChangeText={setName} placeholder={isRestaurant ? 'e.g. Paneer tikka' : `e.g. ${categoryCopy.presets[0]}`} />
            <Field label={isRestaurant ? 'Menu category' : 'Category'} value={category} onChangeText={setCategory} placeholder={isRestaurant ? 'Starters, mains, drinks…' : 'Hair, wellness…'} />
            {!editing && (
              <View style={styles.suggestions}>
                <Text style={styles.suggestionLabel}>Quick add examples</Text>
                <View style={styles.suggestionRow}>
                  {categoryCopy.presets.map((preset) => (
                    <Pressable key={preset} onPress={() => { setName(preset); setValidationError(''); }} accessibilityRole="button" style={styles.suggestion}>
                      <Text style={styles.suggestionText}>{preset}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            {isRestaurant ? (
              <Field label="Price (₹)" value={price} onChangeText={setPrice} placeholder="499" keyboardType="numeric" />
            ) : (
              <View style={styles.inputRow}>
              <Field label="Price (₹)" value={price} onChangeText={setPrice} placeholder="499" keyboardType="numeric" />
              <Field label="Duration (minutes)" value={duration} onChangeText={setDuration} placeholder="45" keyboardType="numeric" />
              </View>
            )}
            <Toggle label={isRestaurant ? 'Menu item is available' : `${categoryCopy.collectionSingular[0].toUpperCase()}${categoryCopy.collectionSingular.slice(1)} is active`} value={active} onValueChange={setActive} />
            <Toggle label={isRestaurant ? 'Show on public menu' : 'Allow online booking'} value={online} onValueChange={setOnline} />
            {!!validationError && <Text accessibilityRole="alert" style={styles.error}>{validationError}</Text>}
            <View style={styles.formActions}>
              <Button label={saveMutation.isPending ? 'Saving…' : `Save ${categoryCopy.collectionSingular}`} onPress={() => saveMutation.mutate()} />
              <Button label="Cancel" variant="secondary" onPress={() => returnToAppointment ? router.back() : setFormOpen(false)} />
            </View>
          </Card>
        )}
        {servicesQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
          servicesQuery.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load services: {servicesQuery.error.message}</Text> :
            servicesQuery.data?.length ? servicesQuery.data.map((service) => (
              <Card key={service.id} style={[styles.row, compact && styles.rowCompact]}>
                <View style={[styles.serviceInfo, compact && styles.serviceInfoCompact]}>
                  <Text style={styles.name} numberOfLines={1}>{service.name}</Text>
                  <Text style={styles.detail}>{isRestaurant ? (service.category || 'Menu item') : `${service.category || 'General'} · ${service.duration_minutes} min`}</Text>
                </View>
                <Text style={[styles.price, compact && styles.mobileMeta]}>₹{service.price}</Text>
                <View style={[styles.status, compact && styles.mobileMeta, !service.active && styles.inactive]}>
                  <Text style={styles.statusText}>{service.active ? 'Active' : 'Inactive'}</Text>
                </View>
                <Button label="Edit" variant="secondary" onPress={() => openEdit(service)} style={styles.editButton} />
              </Card>
            )) : <Text style={styles.empty}>{isRestaurant ? 'No menu items yet. Add dishes and drinks to publish your menu.' : `No ${categoryCopy.collectionPlural.toLowerCase()} yet. Add your first one to start accepting bookings.`}</Text>}
      </ScrollView>
    </Screen>
  );
}

function Field(props: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string; keyboardType?: 'numeric' | 'default' }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <TextInput value={props.value} onChangeText={props.onChangeText} placeholder={props.placeholder} keyboardType={props.keyboardType ?? 'default'} style={styles.input} />
    </View>
  );
}

function Toggle({ label, value, onValueChange }: { label: string; value: boolean; onValueChange: (value: boolean) => void }) {
  return <View style={styles.toggle}><Text style={styles.detail}>{label}</Text><Switch value={value} onValueChange={onValueChange} trackColor={{ true: colors.green }} /></View>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, gap: 12 },
  headerCompact: { flexDirection: 'column', alignItems: 'stretch' },
  fullButton: { width: '100%' },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4 },
  form: { marginBottom: 16 },
  formTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 6 },
  inputRow: { flexDirection: 'row', gap: 10 },
  field: { flex: 1, minWidth: 0 },
  label: { color: colors.text, fontWeight: '700', marginTop: 12, marginBottom: 7, fontSize: 13 },
  input: { height: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12 },
  suggestions: { marginTop: 10 },
  suggestionLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', marginBottom: 8 },
  suggestionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  suggestion: { borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: '#fff' },
  suggestionText: { color: colors.green, fontSize: 11, fontWeight: '700' },
  formActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 18 },
  error: { color: colors.error, marginTop: 12 },
  loader: { padding: 32 },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 36, lineHeight: 22 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  rowCompact: { flexWrap: 'wrap' },
  serviceInfo: { flex: 1, minWidth: 120 },
  serviceInfoCompact: { width: '100%' },
  name: { color: colors.text, fontWeight: '800' },
  detail: { color: colors.muted, marginTop: 4 },
  price: { color: colors.text, fontWeight: '800', width: 64 },
  mobileMeta: { marginTop: 6 },
  status: { backgroundColor: '#DCFCE7', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  inactive: { backgroundColor: '#F1F5F9' },
  statusText: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  editButton: { height: 40, paddingHorizontal: 14 },
});
