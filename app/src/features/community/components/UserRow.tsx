/**
 * Fila de usuario compartida para listas de selección y directorio:
 * avatar + nombre + @usuario/bio, con accesorio opcional a la derecha
 * (checkbox, spinner, chevron…). También exporta los chips de
 * seleccionados usados al armar grupos / agregar miembros.
 */
import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Body } from '@/components/ui';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import type { CommunityUser } from '@/features/community/useCommunityUsers';

export function UserRow({
  user,
  onPress,
  right,
  busy,
  disabled,
  accessibilityLabel,
}: {
  user: CommunityUser;
  onPress: () => void;
  /** Accesorio a la derecha (checkbox, chevron…). Ignorado mientras busy. */
  right?: React.ReactNode;
  /** Muestra un spinner a la derecha y bloquea el tap. */
  busy?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const subtitle = [user.username ? `@${user.username}` : null, user.bio || null]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? user.display_name}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(3),
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(2.5),
        opacity: disabled ? 0.5 : pressed ? 0.6 : 1,
      })}
    >
      <KeyAvatar name={user.display_name} avatarKey={user.avatar_key} size={46} />
      <View style={{ flex: 1 }}>
        <Body style={{ fontFamily: fonts.bodyMedium }} numberOfLines={1}>
          {user.display_name}
        </Body>
        {subtitle ? (
          <Body muted style={{ fontSize: 13 }} numberOfLines={1}>
            {subtitle}
          </Body>
        ) : null}
      </View>
      {busy ? <ActivityIndicator color={softUI.accent} /> : right}
    </Pressable>
  );
}

/** Chips de usuarios seleccionados: avatar chico + nombre, tap para quitar. */
export function SelectedUserChips({
  users,
  onRemove,
}: {
  users: CommunityUser[];
  onRemove: (user: CommunityUser) => void;
}) {
  const t = useTheme();
  if (users.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) }}>
      {users.map((u) => (
        <Pressable
          key={u.id}
          accessibilityRole="button"
          accessibilityLabel={`Quitar a ${u.display_name}`}
          onPress={() => onRemove(u)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing(1.5),
            backgroundColor: t.colors.surfaceHigh,
            borderWidth: 1,
            borderColor: `${softUI.accent}44`,
            borderRadius: 999,
            paddingLeft: spacing(1),
            paddingRight: spacing(2.5),
            paddingVertical: spacing(1),
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <KeyAvatar name={u.display_name} avatarKey={u.avatar_key} size={24} />
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.text }}>
            {u.display_name}
          </Text>
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.textMuted }}>
            ✕
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
