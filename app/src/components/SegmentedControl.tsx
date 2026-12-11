/**
 * Segmented control compartido: pills sobre un track oscuro; la opción
 * activa es una pill blanca con texto oscuro (sistema neutro).
 */
import React from 'react';
import { Pressable, Text, View, ViewStyle } from 'react-native';
import { fonts, softUI, spacing } from '@/theme';

export interface SegmentOption<K extends string> {
  key: K;
  label: string;
}

export function SegmentedControl<K extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: SegmentOption<K>[];
  value: K;
  onChange: (key: K) => void;
  style?: ViewStyle;
}) {
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          backgroundColor: softUI.bgCard,
          borderRadius: softUI.radiusPill,
          padding: 4,
        },
        style,
      ]}
    >
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <Pressable
            key={opt.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.key)}
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              paddingVertical: spacing(2.5),
              borderRadius: softUI.radiusPill,
              backgroundColor: active ? softUI.accent : 'transparent',
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontFamily: fonts.bodyMedium,
                fontSize: 14,
                color: active ? softUI.bgMain : softUI.textSecondary,
              }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
