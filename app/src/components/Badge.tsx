/**
 * Badges compartidos de la lista de chats (y donde hagan falta):
 * contador de no leídos y marca de mención.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { fonts, softUI, useTheme } from '@/theme';

/** Pill con contador (no leídos). `muted` la apaga cuando el chat está silenciado. */
export function CountBadge({
  count,
  muted = false,
  size = 22,
}: {
  count: number;
  muted?: boolean;
  size?: number;
}) {
  const t = useTheme();
  if (count <= 0) return null;
  return (
    <View
      style={{
        backgroundColor: muted ? t.colors.textMuted : t.colors.unreadBadge,
        borderRadius: 999,
        minWidth: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: size * 0.27,
      }}
    >
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: size * 0.55, color: muted ? softUI.textPrimary : softUI.bgMain }}>
        {count > 99 ? '99+' : count}
      </Text>
    </View>
  );
}

/** Chip chico neutro (ej. rol, "Admin"). Nombre heredado del estilo pixel anterior. */
export function PixelTag({ label }: { label: string }) {
  return (
    <View
      style={{
        backgroundColor: softUI.bgCardHover,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
        alignSelf: 'flex-start',
      }}
    >
      <Text
        style={{
          fontFamily: fonts.bodyMedium,
          fontSize: 10,
          color: softUI.textSecondary,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/** Marca de mención "@". */
export function MentionBadge({ size = 22 }: { size?: number }) {
  const t = useTheme();
  return (
    <View
      style={{
        backgroundColor: t.colors.mention,
        borderRadius: 999,
        minWidth: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: size * 0.27,
      }}
    >
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: size * 0.55, color: softUI.bgMain }}>@</Text>
    </View>
  );
}
