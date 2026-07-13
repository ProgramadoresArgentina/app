import React from 'react';
import { View } from 'react-native';
import { format, isToday, isYesterday } from 'date-fns';
import { es } from 'date-fns/locale';

import { Body } from '@/components/ui';
import { spacing, useTheme } from '@/theme';

export function dayLabel(dateISO: string): string {
  const d = new Date(dateISO);
  if (isToday(d)) return 'Hoy';
  if (isYesterday(d)) return 'Ayer';
  const label = format(d, "EEEE d 'de' MMMM", { locale: es });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function DaySeparator({ dateISO }: { dateISO: string }) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="text"
      style={{ alignItems: 'center', marginVertical: spacing(3) }}
    >
      <View
        style={{
          backgroundColor: t.colors.surfaceHigh,
          borderRadius: 999,
          paddingHorizontal: spacing(3),
          paddingVertical: spacing(1),
        }}
      >
        <Body muted style={{ fontSize: 12 }}>
          {dayLabel(dateISO)}
        </Body>
      </View>
    </View>
  );
}
