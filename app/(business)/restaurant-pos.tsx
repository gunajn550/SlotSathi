import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Screen, Card, Button } from '@/components/ui';
import { colors } from '@/theme';
import {
  addRestaurantOrderItem,
  assignRestaurantTable,
  createRestaurantOrderBill,
  createRestaurantTable,
  getBusinessBill,
  listAppointments,
  listBillPayments,
  listRestaurantOrders,
  listRestaurantTables,
  listServices,
  recordBillPayment,
  startRestaurantOrder,
  updateRestaurantOrderStatus,
  type BillPaymentRecord,
  type RestaurantOrderRecord,
} from '@/lib/business-data';
import { useAuthStore } from '@/store/auth';
import { formatBusinessDate, formatBusinessTime } from '@/utils/date';

type PaymentMethod = BillPaymentRecord['method'];

export default function RestaurantPosScreen() {
  const business = useAuthStore((state) => state.business);
  const role = useAuthStore((state) => state.role);
  const isOwner = role === 'owner';
  const businessId = business?.id;
  const queryClient = useQueryClient();
  const [tableName, setTableName] = useState('');
  const [tableCapacity, setTableCapacity] = useState('2');
  const [walkInName, setWalkInName] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [message, setMessage] = useState('');

  const tablesQuery = useQuery({
    queryKey: ['business', businessId, 'restaurant-tables'],
    queryFn: () => listRestaurantTables(businessId!),
    enabled: Boolean(businessId && isOwner),
  });
  const appointmentsQuery = useQuery({
    queryKey: ['business', businessId, 'appointments', 'restaurant-pos'],
    queryFn: () => listAppointments(businessId!),
    enabled: Boolean(businessId && isOwner),
  });
  const servicesQuery = useQuery({
    queryKey: ['business', businessId, 'services'],
    queryFn: () => listServices(businessId!),
    enabled: Boolean(businessId && isOwner),
  });
  const ordersQuery = useQuery({
    queryKey: ['business', businessId, 'restaurant-orders'],
    queryFn: () => listRestaurantOrders(businessId!),
    enabled: Boolean(businessId && isOwner),
  });

  const tables = tablesQuery.data ?? [];
  const services = (servicesQuery.data ?? []).filter((service) => service.active);
  const reservations = useMemo(
    () => (appointmentsQuery.data ?? []).filter((item) => item.partySize && item.status === 'confirmed'),
    [appointmentsQuery.data],
  );
  const orders = ordersQuery.data ?? [];
  const billQuery = useQuery({
    queryKey: ['business', businessId, 'restaurant-bill', selectedOrderId],
    queryFn: () => getBusinessBill({ businessId: businessId!, orderId: selectedOrderId }),
    enabled: Boolean(businessId && isOwner && selectedOrderId),
  });
  const paymentsQuery = useQuery({
    queryKey: ['business', businessId, 'bill-payments', billQuery.data?.id],
    queryFn: () => listBillPayments(businessId!, billQuery.data!.id),
    enabled: Boolean(businessId && isOwner && billQuery.data?.id),
  });
  const paid = useMemo(
    () => (paymentsQuery.data ?? []).reduce((total, payment) => total + payment.amount, 0),
    [paymentsQuery.data],
  );
  const due = Math.max(0, (billQuery.data?.total ?? 0) - paid);

  useEffect(() => {
    if (due > 0) setPaymentAmount(String(due));
  }, [due]);

  const invalidatePos = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['business', businessId, 'restaurant-tables'] }),
      queryClient.invalidateQueries({ queryKey: ['business', businessId, 'appointments'] }),
      queryClient.invalidateQueries({ queryKey: ['business', businessId, 'restaurant-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['business', businessId, 'restaurant-bill', selectedOrderId] }),
      queryClient.invalidateQueries({ queryKey: ['business', businessId, 'bill-payments', billQuery.data?.id] }),
    ]);
  };
  const createTableMutation = useMutation({
    mutationFn: () => {
      const capacity = Number(tableCapacity);
      if (!tableName.trim()) throw new Error('Enter a table name.');
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 30) throw new Error('Capacity must be between 1 and 30.');
      return createRestaurantTable({ businessId: businessId!, name: tableName, capacity });
    },
    onSuccess: async () => {
      await invalidatePos();
      setTableName('');
      setTableCapacity('2');
      setMessage('');
    },
    onError: (error) => setMessage(error.message),
  });
  const assignTableMutation = useMutation({
    mutationFn: (input: { appointmentId: string; tableId: string }) =>
      assignRestaurantTable({ businessId: businessId!, ...input }),
    onSuccess: async () => { await invalidatePos(); setMessage(''); },
    onError: (error) => setMessage(error.message),
  });
  const startOrderMutation = useMutation({
    mutationFn: (input: { tableId: string; appointmentId?: string; customerName?: string }) =>
      startRestaurantOrder({ businessId: businessId!, ...input }),
    onSuccess: async (orderId) => {
      await invalidatePos();
      setSelectedOrderId(orderId);
      setWalkInName('');
      setMessage('');
    },
    onError: (error) => setMessage(error.message),
  });
  const addItemMutation = useMutation({
    mutationFn: (input: { orderId: string; serviceId: string }) =>
      addRestaurantOrderItem({ businessId: businessId!, ...input, quantity: 1 }),
    onSuccess: async () => { await invalidatePos(); setMessage(''); },
    onError: (error) => setMessage(error.message),
  });
  const statusMutation = useMutation({
    mutationFn: (input: { orderId: string; status: 'preparing' | 'ready' | 'served' | 'cancelled' }) =>
      updateRestaurantOrderStatus({ businessId: businessId!, ...input }),
    onSuccess: async () => { await invalidatePos(); setMessage(''); },
    onError: (error) => setMessage(error.message),
  });
  const createBillMutation = useMutation({
    mutationFn: (orderId: string) => createRestaurantOrderBill({ businessId: businessId!, orderId }),
    onSuccess: async () => { await invalidatePos(); setMessage(''); },
    onError: (error) => setMessage(error.message),
  });
  const paymentMutation = useMutation({
    mutationFn: () => {
      const amount = Number(paymentAmount);
      if (!billQuery.data) throw new Error('Create a bill before recording payment.');
      if (!Number.isInteger(amount) || amount <= 0) throw new Error('Enter a whole-number payment amount greater than zero.');
      if (amount > due) throw new Error('Payment cannot exceed the remaining balance.');
      return recordBillPayment({
        businessId: businessId!,
        billId: billQuery.data.id,
        amount,
        method: paymentMethod,
        reference: paymentReference,
      });
    },
    onSuccess: async () => {
      await invalidatePos();
      setPaymentReference('');
      setMessage('');
    },
    onError: (error) => setMessage(error.message),
  });

  const orderTotal = (order: RestaurantOrderRecord) =>
    order.restaurant_order_items.reduce((total, item) => total + item.quantity * item.unit_price, 0);
  const isTableBusy = (tableId: string) => {
    const now = Date.now();
    return orders.some((order) => order.table_id === tableId && order.status !== 'closed' && order.status !== 'cancelled')
      || reservations.some((reservation) =>
        reservation.tableId === tableId
        && new Date(reservation.startsAt).getTime() <= now
        && new Date(reservation.endsAt).getTime() > now,
      );
  };

  const renderQueryError = (error: Error | null) =>
    error ? <Text accessibilityRole="alert" style={styles.error}>{error.message}</Text> : null;

  if (!isOwner) {
    return <Screen><Text style={styles.error}>Only the business owner can manage restaurant tables and POS.</Text></Screen>;
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text style={styles.title}>Restaurant tables & POS</Text>
        <Text style={styles.subtitle}>Manage table assignments, orders, kitchen status, bills and recorded payments.</Text>
        {!!message && <Text accessibilityRole="alert" style={styles.error}>{message}</Text>}

        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>Tables</Text>
          <View style={styles.formRow}>
            <TextInput value={tableName} onChangeText={setTableName} placeholder="Table name (e.g. Table 1)" style={[styles.input, styles.tableNameInput]} />
            <TextInput value={tableCapacity} onChangeText={setTableCapacity} placeholder="Seats" keyboardType="numeric" style={[styles.input, styles.capacityInput]} />
            <Button label={createTableMutation.isPending ? 'Adding…' : 'Add table'} onPress={() => { setMessage(''); createTableMutation.mutate(); }} />
          </View>
          <TextInput
            value={walkInName}
            onChangeText={setWalkInName}
            placeholder="Walk-in customer name"
            style={styles.input}
          />
          {tablesQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
            tablesQuery.error ? renderQueryError(tablesQuery.error) :
              tables.length ? tables.map((table) => (
                <View key={table.id} style={styles.tableRow}>
                  <View style={styles.flex}>
                    <Text style={styles.itemTitle}>{table.name}</Text>
                    <Text style={styles.detail}>
                      {table.capacity} seats · {!table.active ? 'Inactive' : isTableBusy(table.id) ? 'Occupied / reserved' : 'Available'}
                    </Text>
                  </View>
                  {table.active && !tablesQuery.isPending && !appointmentsQuery.isPending && !ordersQuery.isPending && !isTableBusy(table.id) && (
                    <Button
                      label="Start walk-in"
                      variant="secondary"
                      onPress={() => {
                        setMessage('');
                        startOrderMutation.mutate({ tableId: table.id, customerName: walkInName });
                      }}
                      style={styles.smallButton}
                    />
                  )}
                </View>
              )) : <Text style={styles.empty}>Add tables before assigning reservations or starting walk-in orders.</Text>}
        </Card>

        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>Confirmed reservations · table assignment</Text>
          {appointmentsQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
            appointmentsQuery.error ? renderQueryError(appointmentsQuery.error) :
              reservations.length ? reservations.map((reservation) => (
                <View key={reservation.id} style={styles.reservation}>
                  <View style={styles.flex}>
                    <Text style={styles.itemTitle}>{reservation.customerName} · {reservation.partySize} guests</Text>
                    <Text style={styles.detail}>
                      {formatBusinessDate(reservation.startsAt, business?.timezone ?? 'Asia/Kolkata')} · {formatBusinessTime(reservation.startsAt, business?.timezone ?? 'Asia/Kolkata')} · {reservation.status}
                    </Text>
                    <Text style={styles.detail}>
                      {reservation.tableId ? `Assigned: ${tables.find((table) => table.id === reservation.tableId)?.name ?? 'Table'}` : 'No table assigned'}
                    </Text>
                  </View>
                  {tables.length > 0 && (
                    <View style={styles.tableChoices}>
                      {tables.filter((table) => table.active && table.capacity >= (reservation.partySize ?? 0)).map((table) => (
                        <Button
                          key={table.id}
                          label={reservation.tableId === table.id ? `${table.name} ✓` : table.name}
                          variant="secondary"
                          onPress={() => {
                            setMessage('');
                            assignTableMutation.mutate({ appointmentId: reservation.id, tableId: table.id });
                          }}
                          style={styles.smallButton}
                        />
                      ))}
                    </View>
                  )}
                  {reservation.tableId
                    && new Date(reservation.startsAt) <= new Date()
                    && new Date(reservation.endsAt) > new Date() && (
                    <Button
                      label="Start order"
                      onPress={() => {
                        setMessage('');
                        startOrderMutation.mutate({ tableId: reservation.tableId!, appointmentId: reservation.id });
                      }}
                      style={styles.smallButton}
                    />
                  )}
                </View>
              )) : <Text style={styles.empty}>No active restaurant reservations.</Text>}
          {tablesQuery.error && renderQueryError(tablesQuery.error)}
        </Card>

        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>Orders</Text>
          {ordersQuery.isPending ? <ActivityIndicator color={colors.green} style={styles.loader} /> :
            ordersQuery.error ? renderQueryError(ordersQuery.error) :
              orders.length ? orders.map((order) => (
                <Pressable key={order.id} onPress={() => { setSelectedOrderId(order.id); setMessage(''); }}>
                  <View style={[styles.order, selectedOrderId === order.id && styles.orderSelected]}>
                    <View style={styles.orderHeader}>
                      <View style={styles.flex}>
                        <Text style={styles.itemTitle}>{order.customer_name} · {tables.find((table) => table.id === order.table_id)?.name ?? 'Table'}</Text>
                        <Text style={styles.detail}>{order.status.toUpperCase()} · {order.restaurant_order_items.length} item types</Text>
                      </View>
                      <Text style={styles.itemTitle}>₹{orderTotal(order).toLocaleString('en-IN')}</Text>
                    </View>
                    {order.restaurant_order_items.map((item) => (
                      <Text key={item.id} style={styles.detail}>
                        {item.quantity} × {services.find((service) => service.id === item.service_id)?.name ?? 'Menu item'} · ₹{(item.quantity * item.unit_price).toLocaleString('en-IN')}
                      </Text>
                    ))}
                    {selectedOrderId === order.id && (
                      <View style={styles.selectedOrderActions}>
                        {order.status === 'open' && (
                          <>
                            <Text style={styles.sectionLabel}>Add menu items</Text>
                            {services.length ? services.map((service) => (
                              <View key={service.id} style={styles.menuRow}>
                                <View style={styles.flex}>
                                  <Text style={styles.itemTitle}>{service.name}</Text>
                                  <Text style={styles.detail}>₹{service.price}</Text>
                                </View>
                                <Button label="+ Add" variant="secondary" onPress={() => {
                                  setMessage('');
                                  addItemMutation.mutate({ orderId: order.id, serviceId: service.id });
                                }} style={styles.smallButton} />
                              </View>
                            )) : <Text style={styles.empty}>Add active menu items in Menu before taking orders.</Text>}
                            {order.restaurant_order_items.length > 0
                              ? <Button label="Send to kitchen" onPress={() => statusMutation.mutate({ orderId: order.id, status: 'preparing' })} />
                              : <Text style={styles.empty}>Add at least one menu item before sending the order to the kitchen.</Text>}
                            <Button label="Cancel order" variant="secondary" onPress={() => statusMutation.mutate({ orderId: order.id, status: 'cancelled' })} />
                          </>
                        )}
                        {order.status === 'preparing' && (
                          <Button label="Mark ready" onPress={() => statusMutation.mutate({ orderId: order.id, status: 'ready' })} />
                        )}
                        {order.status === 'ready' && (
                          <Button label="Mark served" onPress={() => statusMutation.mutate({ orderId: order.id, status: 'served' })} />
                        )}
                        {order.status === 'served' && !billQuery.data && (
                          <Button label={createBillMutation.isPending ? 'Creating bill…' : 'Create bill'} onPress={() => createBillMutation.mutate(order.id)} />
                        )}
                        {(order.status === 'served' || order.status === 'closed') && billQuery.data && (
                          <View style={styles.billBox}>
                            <Text style={styles.sectionLabel}>Bill total: ₹{billQuery.data.total.toLocaleString('en-IN')}</Text>
                            <Text style={styles.detail}>Paid: ₹{paid.toLocaleString('en-IN')} · Balance: ₹{due.toLocaleString('en-IN')}</Text>
                            {paymentsQuery.isPending ? <ActivityIndicator color={colors.green} /> :
                              paymentsQuery.error ? renderQueryError(paymentsQuery.error) :
                                paymentsQuery.data?.map((payment) => (
                                  <Text key={payment.id} style={styles.detail}>
                                    {payment.method.toUpperCase()} · ₹{payment.amount.toLocaleString('en-IN')}
                                  </Text>
                                ))}
                            {due > 0 && order.status === 'served' && (
                              <>
                                <TextInput value={paymentAmount} onChangeText={setPaymentAmount} placeholder="Payment amount (₹)" keyboardType="numeric" style={styles.input} />
                                <View style={styles.methods}>
                                  {(['cash', 'upi', 'card', 'other'] as const).map((value) => (
                                    <Pressable key={value} onPress={() => setPaymentMethod(value)} style={[styles.method, paymentMethod === value && styles.methodActive]}>
                                      <Text style={[styles.methodText, paymentMethod === value && styles.methodTextActive]}>{value.toUpperCase()}</Text>
                                    </Pressable>
                                  ))}
                                </View>
                                <TextInput value={paymentReference} onChangeText={setPaymentReference} placeholder="Reference (optional)" style={styles.input} />
                                <Button label={paymentMutation.isPending ? 'Saving payment…' : 'Record payment'} onPress={() => paymentMutation.mutate()} />
                              </>
                            )}
                            {due === 0 && <Text style={styles.paid}>{order.status === 'closed' ? 'Paid in full · table released.' : 'Paid in full.'}</Text>}
                          </View>
                        )}
                        {order.status === 'cancelled' && <Text style={styles.detail}>Order cancelled.</Text>}
                      </View>
                    )}
                  </View>
                </Pressable>
              )) : <Text style={styles.empty}>No orders yet. Start an order from a table or confirmed reservation.</Text>}
          {billQuery.error && renderQueryError(billQuery.error)}
          {paymentsQuery.error && renderQueryError(paymentsQuery.error)}
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 28 },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  subtitle: { color: colors.muted, marginTop: -8, lineHeight: 20 },
  section: { gap: 12 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  sectionLabel: { color: colors.text, fontWeight: '800', marginTop: 6 },
  formRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  input: { height: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 9, paddingHorizontal: 10, backgroundColor: '#fff' },
  tableNameInput: { flex: 1, minWidth: 160 },
  capacityInput: { width: 72 },
  tableRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  reservation: { gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
  tableChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  order: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, marginTop: 8, gap: 5 },
  orderSelected: { borderColor: colors.green, backgroundColor: '#F8FCFA' },
  orderHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  selectedOrderActions: { gap: 10, marginTop: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  billBox: { gap: 8, backgroundColor: '#F7FAF8', borderRadius: 10, padding: 12 },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  method: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  methodActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  methodText: { color: colors.muted, fontWeight: '800', fontSize: 10 },
  methodTextActive: { color: '#fff' },
  paid: { color: colors.green, fontWeight: '800', marginTop: 4 },
  itemTitle: { color: colors.text, fontWeight: '800' },
  detail: { color: colors.muted, fontSize: 12, marginTop: 3 },
  flex: { flex: 1, minWidth: 140 },
  smallButton: { height: 38, paddingHorizontal: 10 },
  loader: { padding: 24 },
  empty: { color: colors.muted, paddingVertical: 8, lineHeight: 20 },
  error: { color: colors.error, marginVertical: 6, lineHeight: 20 },
});
