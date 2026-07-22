/**
 * Par de acciones universal del header: notificaciones (con badge) y acceso
 * a tu perfil (avatar). Se muestra en el PageHeader de todas las pantallas
 * principales, siempre en el mismo lugar (extremo derecho).
 */
import React from 'react';
import { Pressable } from 'react-native';
import { useRouter } from 'expo-router';

import { HeaderActionButton } from '@/components/PageHeader';
import { Avatar } from '@/components/ui';
import { useSession } from '@/stores/session';
import { useMediaUrl } from '@/lib/media';
import { useNotifications } from '@/features/notifications/hooks';

export function GlobalHeaderActions() {
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const notifications = useNotifications();
  const unread = (notifications.data ?? []).filter((n) => !n.read_at).length;
  const { url: avatarUrl } = useMediaUrl(profile?.avatar_key);

  return (
    <>
      <HeaderActionButton
        icon={unread > 0 ? 'notifications' : 'notifications-outline'}
        accessibilityLabel="Notificaciones"
        badge={unread}
        onPress={() => router.push('/notifications')}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tu perfil"
        hitSlop={6}
        onPress={() => router.push('/(tabs)/settings')}
      >
        <Avatar name={profile?.display_name ?? '?'} uri={avatarUrl} size={34} />
      </Pressable>
    </>
  );
}
