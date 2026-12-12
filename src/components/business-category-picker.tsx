import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '@/theme';
import { BUSINESS_CATEGORY_OPTIONS, getBusinessCategory } from '@/utils/business-category';

export function BusinessCategoryPicker(props: { value: string; onChange: (value: string) => void }) {
  const selected = getBusinessCategory(props.value);
  const isCustom = selected === 'Other' && props.value.trim() !== '' && getBusinessCategory(props.value) === 'Other' && props.value.trim().toLowerCase() !== 'other';

  return (
    <View>
      <Text style={styles.label}>Business category</Text>
      <View style={styles.options}>
        {BUSINESS_CATEGORY_OPTIONS.map((category) => {
          const active = selected === category;
          return (
            <Pressable
              key={category}
              onPress={() => props.onChange(category)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.option, active && styles.optionActive]}
            >
              <Text style={[styles.optionText, active && styles.optionTextActive]}>{category}</Text>
            </Pressable>
          );
        })}
      </View>
      {selected === 'Other' && (
        <TextInput
          value={isCustom ? props.value : ''}
          onChangeText={(value) => props.onChange(value || 'Other')}
          placeholder="Enter your business type (optional)"
          style={styles.input}
          accessibilityLabel="Custom business category"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.text, fontWeight: '700', marginTop: 12, marginBottom: 8 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#fff' },
  optionActive: { borderColor: colors.green, backgroundColor: '#F0FBF6' },
  optionText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  optionTextActive: { color: colors.green },
  input: { height: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, marginTop: 10, backgroundColor: '#fff' },
});
