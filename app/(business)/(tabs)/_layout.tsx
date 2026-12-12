import React from 'react';
import { Tabs } from 'expo-router';
import { useWindowDimensions } from 'react-native';
import { BarChart3, CalendarDays, LayoutDashboard, Settings, Users } from 'lucide-react-native';
import { colors } from '@/theme';

export default function BusinessTabsLayout() {
  const { width } = useWindowDimensions();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.green,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          height: width < 380 ? 60 : 68,
          paddingTop: 6,
          paddingBottom: 6,
          borderTopColor: colors.border,
          backgroundColor: '#FFFFFF',
        },
        tabBarLabelStyle: { fontSize: width < 380 ? 9 : 10, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="dashboard" options={{ title: 'Dashboard', tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size} /> }} />
      <Tabs.Screen name="appointments" options={{ title: 'Bookings', tabBarIcon: ({ color, size }) => <CalendarDays color={color} size={size} /> }} />
      <Tabs.Screen name="customers" options={{ title: 'Customers', tabBarIcon: ({ color, size }) => <Users color={color} size={size} /> }} />
      <Tabs.Screen name="reports" options={{ title: 'Reports', tabBarIcon: ({ color, size }) => <BarChart3 color={color} size={size} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color, size }) => <Settings color={color} size={size} /> }} />
      <Tabs.Screen name="create-appointment" options={{ href: null, title: 'New booking' }} />
    </Tabs>
  );
}
