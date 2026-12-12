import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import { addWalkIn, listQueue, updateQueueEntry } from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';

export default function QueueScreen() {
  const business = useAuthStore((state) => state.business);
  const businessId = business?.id;
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const compact = width < 520;
  const [formOpen, setFormOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [message, setMessage] = useState('');
  const queueKey = ['business', businessId, 'queue'];
  const queueQuery = useQuery({
    queryKey: queueKey,
    queryFn: () => listQueue(businessId!),
    enabled: Boolean(businessId),
  });
  const addMutation = useMutation({
    mutationFn: () => {
      if (!customerName.trim()) throw new Error('Enter the walk-in customer name.');
      return addWalkIn({ businessId: businessId!, customerName });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queueKey });
      setCustomerName('');
      setMessage('');
      setFormOpen(false);
    },
    onError: (error) => setMessage(error.message),
  });
  const updateMutation = useMutation({
    mutationFn: (input: { id: string; status: string }) => updateQueueEntry({ businessId: businessId!, ...input }),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: queueKey }),
    onError: (error) => setMessage(error.message),
  });

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={[styles.header, compact && styles.headerCompact]}>
          <View><Text style={styles.title}>Walk-in queue</Text><Text style={styles.subtitle}>Manage walk-ins separately from appointments.</Text></View>
          <Button label="＋  Add walk-in" onPress={() => { setMessage(''); setFormOpen((value) => !value); }} style={compact ? styles.fullButton : undefined} />
        </View>
        {formOpen && (
          <Card style={styles.form}>
            <Text style={styles.formTitle}>Add a walk-in</Text>
            <TextInput value={customerName} onChangeText={setCustomerName} placeholder="Customer name" style={styles.input} />
            {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
            <View style={styles.actions}>
              <Button label={addMutation.isPending ? 'Adding…' : 'Add to queue'} onPress={() => addMutation.mutate()} />
              <Button label="Cancel" variant="secondary" onPress={() => setFormOpen(false)} />
            </View>
          </Card>
        )}
        {queueQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
          queueQuery.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load queue: {queueQuery.error.message}</Text> :
            queueQuery.data?.length ? queueQuery.data.map((entry) => {
              const waitingMinutes = Math.max(0, Math.floor((Date.now() - new Date(entry.created_at).getTime()) / 60000));
              const serving = entry.status === 'serving';
              return (
                <Card key={entry.id} style={styles.row}>
                  <View style={[styles.number, serving && styles.numberServing]}><Text style={styles.numberText}>{entry.queue_number}</Text></View>
                  <View style={styles.customerInfo}>
                    <Text style={styles.name} numberOfLines={1}>{entry.customer_name}</Text>
                    <Text style={styles.status}>{serving ? 'Being served' : `Waiting · ${waitingMinutes} min`}</Text>
                  </View>
                  <View style={styles.actionsInline}>
                    <Button
                      label={serving ? 'Complete' : 'Serve'}
                      variant={serving ? 'secondary' : 'primary'}
                      onPress={() => updateMutation.mutate({ id: entry.id, status: serving ? 'completed' : 'serving' })}
                      style={compact ? styles.compactAction : undefined}
                    />
                    <Button label="Cancel" variant="secondary" onPress={() => updateMutation.mutate({ id: entry.id, status: 'cancelled' })} style={styles.cancelAction} />
                  </View>
                </Card>
              );
            }) : <Text style={styles.empty}>The walk-in queue is empty.</Text>}
        {!!updateMutation.error && <Text accessibilityRole="alert" style={styles.error}>{updateMutation.error.message}</Text>}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, gap: 12 },
  headerCompact: { flexDirection: 'column', alignItems: 'stretch' },
  fullButton: { width: '100%' },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4, lineHeight: 20 },
  form: { marginBottom: 14 },
  formTitle: { color: colors.text, fontWeight: '800', fontSize: 16, marginBottom: 12 },
  input: { height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 10, flexWrap: 'wrap' },
  number: { minWidth: 50, height: 44, borderRadius: 12, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  numberServing: { backgroundColor: colors.green },
  numberText: { color: '#fff', fontWeight: '800' },
  customerInfo: { flex: 1, minWidth: 100 },
  name: { color: colors.text, fontWeight: '800' },
  status: { color: colors.muted, marginTop: 4, fontSize: 12 },
  actionsInline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  compactAction: { paddingHorizontal: 12, height: 42 },
  cancelAction: { height: 42, paddingHorizontal: 10 },
  loader: { padding: 32 },
  error: { color: colors.error, marginTop: 12 },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 36 },
});
