/**
 * Segmented control compartido: track hundido con pills, opción activa
 * resaltada con surface + borde. Usado para los filtros de Chats.
 */
import React from 'react';
import { Pressable, Text, View, ViewStyle } from 'react-native';
import { fonts, softUI, spacing, useTheme } from '@/theme';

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
  const t = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          backgroundColor: t.colors.surfaceLow,
          borderRadius: 14,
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
              paddingVertical: spacing(2),
              borderRadius: 11,
              backgroundColor: active ? t.colors.surface : 'transparent',
              borderWidth: active ? 1 : 0,
              borderColor: `${softUI.accent}55`,
            }}
          >
            <Text
              style={{
                fontFamily: fonts.pixel,
                fontSize: 12,
                letterSpacing: 0.5,
                textTransform: 'uppercase',
                color: active ? softUI.accent : t.colors.textMuted,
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
