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
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: size * 0.55, color: muted ? '#fff' : softUI.bgMain }}>
        {count > 99 ? '99+' : count}
      </Text>
    </View>
  );
}

/** Tag pixelado estilo terminal: borde lima, texto en mayúsculas. */
export function PixelTag({ label }: { label: string }) {
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: `${softUI.accent}88`,
        borderRadius: 4,
        paddingHorizontal: 6,
        paddingVertical: 2,
        alignSelf: 'flex-start',
      }}
    >
      <Text
        style={{
          fontFamily: fonts.pixel,
          fontSize: 8,
          letterSpacing: 0.5,
          textTransform: 'uppercase',
          color: softUI.accent,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/** Marca de mención "@" (azul). */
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
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: size * 0.55, color: '#fff' }}>@</Text>
    </View>
  );
}
