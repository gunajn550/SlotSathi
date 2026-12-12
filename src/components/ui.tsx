import React, { ReactNode } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, useWindowDimensions, View, ViewStyle } from 'react-native';
import { colors, spacing } from '@/theme';

export function Screen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const { width } = useWindowDimensions();
  const horizontalPadding = width < 380 ? spacing.md : width < 768 ? 20 : spacing.lg;
  return (
    <View style={[styles.screen, { paddingHorizontal: horizontalPadding }, style]}>
      <View style={styles.content}>{children}</View>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  style,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'accent';
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={4}
      style={({ pressed }) => [
        styles.button,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'accent' && styles.buttonAccent,
        pressed && styles.pressed,
        style,
      ]}
    >
      <Text style={[styles.buttonText, variant === 'secondary' && styles.buttonTextSecondary]}>{label}</Text>
    </Pressable>
  );
}

export function Metric({ label, value, tone = 'green' }: { label: string; value: string; tone?: 'green' | 'navy' | 'warning' }) {
  const { width } = useWindowDimensions();
  const toneColor = tone === 'warning' ? colors.warning : tone === 'navy' ? colors.navy : colors.green;
  return (
    <Card style={[styles.metric, { width: width < 700 ? '47%' : '23%' }]}>
      <View style={[styles.metricDot, { backgroundColor: toneColor }]} />
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingVertical: spacing.md },
  content: { flex: 1, width: '100%', maxWidth: 1200, alignSelf: 'center' },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  button: { minHeight: 48, borderRadius: 12, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonSecondary: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  buttonAccent: { backgroundColor: colors.green },
  pressed: { opacity: 0.82 },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', textAlign: 'center' },
  buttonTextSecondary: { color: colors.navy },
  metric: { minWidth: 0, gap: 4, padding: 14 },
  metricDot: { width: 8, height: 8, borderRadius: 4, marginBottom: 6 },
  metricValue: { color: colors.text, fontSize: 28, fontWeight: '800' },
  metricLabel: { color: colors.muted, fontSize: 13, fontWeight: '600' },
});
