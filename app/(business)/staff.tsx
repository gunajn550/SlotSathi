import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import { createStaff, listAppointments, listStaff, listStaffCommissionRates, setStaffActive, setStaffCommissionPercent } from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';
import { localDayBounds } from '@/utils/date';
import { getBusinessCategory } from '@/utils/business-category';

export default function StaffScreen() {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const returnToAppointment = from === 'appointment';
  const business = useAuthStore((state) => state.business);
  const userRole = useAuthStore((state) => state.role);
  const isOwner = userRole === 'owner';
  const isSalon = getBusinessCategory(business?.category) === 'Salon & Beauty';
  const businessId = business?.id;
  const queryClient = useQueryClient();
  const { width } = useWindowDimensions();
  const compact = width < 520;
  const [formOpen, setFormOpen] = useState(returnToAppointment);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [commissionPercent, setCommissionPercent] = useState('0');
  const [editingCommissionStaffId, setEditingCommissionStaffId] = useState('');
  const [editingCommissionPercent, setEditingCommissionPercent] = useState('');
  const [message, setMessage] = useState('');
  const timezone = business?.timezone ?? 'Asia/Kolkata';
  const today = localDayBounds(new Date(), timezone);
  const staffKey = ['business', businessId, 'staff'];
  const commissionRatesKey = ['business', businessId, 'staff-commission-rates'];
  const staffQuery = useQuery({
    queryKey: staffKey,
    queryFn: () => listStaff(businessId!),
    enabled: Boolean(businessId),
  });
  const commissionRatesQuery = useQuery({
    queryKey: commissionRatesKey,
    queryFn: () => listStaffCommissionRates(businessId!),
    enabled: Boolean(businessId && isSalon && isOwner),
  });
  const todayQuery = useQuery({
    queryKey: ['business', businessId, 'appointments', today.start],
    queryFn: () => listAppointments(businessId!, today.start, today.end),
    enabled: Boolean(businessId),
  });
  const createMutation = useMutation({
    mutationFn: () => {
      if (!name.trim()) throw new Error('Enter a staff member name.');
      const commission = Number(commissionPercent);
      if (isSalon && (!Number.isFinite(commission) || commission < 0 || commission > 100)) {
        throw new Error('Commission must be between 0 and 100 percent.');
      }
      return createStaff({ businessId: businessId!, name, role, commissionPercent: isSalon ? commission : 0 });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['business', businessId] });
      setName('');
      setRole('');
      setCommissionPercent('0');
      setMessage('');
      setFormOpen(false);
      if (returnToAppointment) router.back();
    },
    onError: (error) => setMessage(error.message),
  });
  const activeMutation = useMutation({
    mutationFn: (input: { staffId: string; active: boolean }) => setStaffActive({ businessId: businessId!, ...input }),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: staffKey }),
    onError: (error) => setMessage(error.message),
  });
  const commissionMutation = useMutation({
    mutationFn: (input: { staffId: string; commissionPercent: number }) =>
      setStaffCommissionPercent({ businessId: businessId!, ...input }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: commissionRatesKey });
      setEditingCommissionStaffId('');
      setEditingCommissionPercent('');
      setMessage('');
    },
    onError: (error) => setMessage(error.message),
  });
  const saveCommission = (staffId: string) => {
    const commission = Number(editingCommissionPercent);
    if (!Number.isFinite(commission) || commission < 0 || commission > 100) {
      setMessage('Commission must be between 0 and 100 percent.');
      return;
    }
    setMessage('');
    commissionMutation.mutate({ staffId, commissionPercent: commission });
  };

  const header = (
    <View style={[styles.header, compact && styles.headerCompact]}>
      <View><Text style={styles.title}>Staff</Text><Text style={styles.subtitle}>Manage the team and daily schedules.</Text></View>
      <Button label="＋  Add staff" onPress={() => { setMessage(''); setFormOpen((value) => !value); }} style={compact ? styles.fullButton : undefined} />
    </View>
  );

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {header}
        {formOpen && (
          <Card style={styles.form}>
            <Text style={styles.section}>Add a team member</Text>
            <Text style={styles.label}>Name</Text>
            <TextInput value={name} onChangeText={setName} placeholder="Staff member name" style={styles.input} />
            <Text style={styles.label}>Role / speciality</Text>
            <TextInput value={role} onChangeText={setRole} placeholder="Stylist, therapist…" style={styles.input} />
            {isSalon && isOwner && (
              <>
                <Text style={styles.label}>Commission rate (%)</Text>
                <TextInput
                  value={commissionPercent}
                  onChangeText={setCommissionPercent}
                  placeholder="0"
                  keyboardType="decimal-pad"
                  style={styles.input}
                />
              </>
            )}
            {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
            <View style={styles.actions}>
              <Button label={createMutation.isPending ? 'Saving…' : 'Add staff'} onPress={() => createMutation.mutate()} />
              <Button label="Cancel" variant="secondary" onPress={() => returnToAppointment ? router.back() : setFormOpen(false)} />
            </View>
          </Card>
        )}
        {staffQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
          staffQuery.error ? <Text accessibilityRole="alert" style={styles.error}>Could not load staff: {staffQuery.error.message}</Text> :
            staffQuery.data?.length ? staffQuery.data.map((member) => {
              const appointmentCount = (todayQuery.data ?? []).filter((item) => item.staffName === member.name && ['pending', 'confirmed', 'completed'].includes(item.status)).length;
              const commissionRate = commissionRatesQuery.data?.find((rate) => rate.staffId === member.id)?.commissionPercent ?? 0;
              return (
                <Card key={member.id} style={styles.row}>
                  <View style={styles.avatar}><Text style={styles.initial}>{member.name.charAt(0).toUpperCase()}</Text></View>
                  <View style={styles.memberInfo}>
                    <Text style={styles.name} numberOfLines={1}>{member.name}</Text>
                    <Text style={styles.detail}>{member.role || 'Team member'} · {appointmentCount} today</Text>
                    {isSalon && isOwner && (
                      <View style={styles.commissionRow}>
                        {editingCommissionStaffId === member.id ? (
                          <>
                            <TextInput
                              value={editingCommissionPercent}
                              onChangeText={setEditingCommissionPercent}
                              keyboardType="decimal-pad"
                              style={styles.commissionInput}
                              accessibilityLabel={`Commission rate for ${member.name}`}
                            />
                            <Button
                              label={commissionMutation.isPending ? 'Saving…' : 'Save rate'}
                              onPress={() => saveCommission(member.id)}
                              style={styles.commissionButton}
                            />
                            <Button
                              label="Cancel"
                              variant="secondary"
                              onPress={() => setEditingCommissionStaffId('')}
                              style={styles.commissionButton}
                            />
                          </>
                        ) : (
                          <>
                            <Text style={styles.detail}>
                              Commission {commissionRatesQuery.isPending ? '…' : `${commissionRate}%`}
                            </Text>
                            <Button
                              label="Edit rate"
                              variant="secondary"
                              onPress={() => {
                                setEditingCommissionStaffId(member.id);
                                setEditingCommissionPercent(String(commissionRate));
                                setMessage('');
                              }}
                              style={styles.commissionButton}
                            />
                          </>
                        )}
                      </View>
                    )}
                  </View>
                  <View style={[styles.status, !member.active && styles.inactive]}><Text style={styles.statusText}>{member.active ? 'Active' : 'Inactive'}</Text></View>
                  <Button
                    label={member.active ? 'Deactivate' : 'Activate'}
                    variant="secondary"
                    onPress={() => activeMutation.mutate({ staffId: member.id, active: !member.active })}
                    style={styles.actionButton}
                  />
                </Card>
              );
            }) : <Text style={styles.empty}>No staff members yet. Add the people who provide your services.</Text>}
        {!!message && !formOpen && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}
        {!!activeMutation.error && <Text accessibilityRole="alert" style={styles.error}>{activeMutation.error.message}</Text>}
        {!!commissionMutation.error && <Text accessibilityRole="alert" style={styles.error}>{commissionMutation.error.message}</Text>}
        {!!commissionRatesQuery.error && <Text accessibilityRole="alert" style={styles.error}>Could not load commission rates: {commissionRatesQuery.error.message}</Text>}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, gap: 12 },
  headerCompact: { flexDirection: 'column', alignItems: 'stretch' },
  fullButton: { width: '100%' },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: 4 },
  form: { marginBottom: 14 },
  section: { color: colors.text, fontWeight: '800', fontSize: 17 },
  label: { color: colors.text, fontWeight: '700', marginTop: 12, marginBottom: 7 },
  input: { height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 18 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 10, flexWrap: 'wrap' },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#E7F7F0', alignItems: 'center', justifyContent: 'center' },
  initial: { color: colors.green, fontWeight: '800', fontSize: 17 },
  memberInfo: { flex: 1, minWidth: 110 },
  commissionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 },
  commissionInput: { width: 76, height: 38, borderWidth: 1, borderColor: colors.border, borderRadius: 9, paddingHorizontal: 8, backgroundColor: '#fff' },
  commissionButton: { height: 38, paddingHorizontal: 10 },
  name: { color: colors.text, fontWeight: '800' },
  detail: { color: colors.muted, marginTop: 4, fontSize: 12 },
  status: { backgroundColor: '#DCFCE7', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5 },
  inactive: { backgroundColor: '#F1F5F9' },
  statusText: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  actionButton: { height: 40, paddingHorizontal: 12 },
  loader: { padding: 32 },
  error: { color: colors.error, marginTop: 12 },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 36, lineHeight: 22 },
});
