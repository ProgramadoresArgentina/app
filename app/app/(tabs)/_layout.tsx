import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BAR_H, FloatingTabBar, TabBarCircleButton, TabDot, type TabItemConfig } from '@/components/FloatingTabBar';
import { Avatar } from '@/components/ui';
import { isMutedChat } from '@/features/chat/chatList';
import { useChats } from '@/features/chat/useChats';
import { useNotifications } from '@/features/notifications/hooks';
import { useMediaUrl } from '@/lib/media';
import { useSession } from '@/stores/session';
import { fonts, softUI, spacing, useTheme } from '@/theme';

/** Punto rojo en el Muro si hay mensajes sin leer en chats no silenciados. */
function ChatsUnreadDot() {
  const t = useTheme();
  const { data } = useChats();
  const any = (data ?? []).some((i) => i.membership.unread_count > 0 && !isMutedChat(i));
  return any ? <TabDot color={t.colors.danger} /> : null;
}

// Orden = orden en la barra. Posts (editorial) sigue oculto; su ruta existe
// para los links de notificaciones.
const TAB_ITEMS: Record<string, TabItemConfig> = {
  chats: {
    label: 'Muro',
    icon: 'home-outline',
    iconActive: 'home',
    badge: <ChatsUnreadDot />,
  },
  events: { label: 'Eventos', icon: 'calendar-outline', iconActive: 'calendar' },
  // Trabajos: oculto del menú por ahora (la ruta sigue existiendo).
  // Perfil no va en la pill: vive en el círculo de la derecha (tu avatar).
};

type MenuItem = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  href: string;
  count?: number;
};

/**
 * Círculo a la derecha de la barra: tu avatar. Al tocarlo abre el menú
 * (Ver perfil primero). Con el aro blanco cuando estás en tu perfil.
 */
function TabMenu({ onProfile }: { onProfile: boolean }) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const isAdmin = useSession((s) => s.profile?.is_global_admin ?? false);
  const profile = useSession((s) => s.profile);
  const avatar = useMediaUrl(profile?.avatar_key);
  const notifications = useNotifications();
  const unread = (notifications.data ?? []).filter((n) => !n.read_at).length;

  const items: MenuItem[] = [
    { icon: 'person-circle-outline', label: 'Ver perfil', href: '/(tabs)/settings' },
    { icon: 'notifications-outline', label: 'Notificaciones', href: '/notifications', count: unread },
    { icon: 'ban-outline', label: 'Usuarios bloqueados', href: '/settings/blocked' },
  ];
  if (isAdmin) items.push({ icon: 'shield-checkmark-outline', label: 'Cola de reportes', href: '/moderation' });

  return (
    <>
      <View>
        <TabBarCircleButton bare accessibilityLabel="Tu perfil y menú" onPress={() => setOpen(true)}>
          {/* Tu avatar llenando el círculo (aro blanco si estás en tu perfil) + ícono de menú. */}
          <View style={[styles.profileItem, onProfile && styles.profileItemOn]}>
            <Avatar name={profile?.display_name ?? '?'} uri={avatar.url} loading={avatar.isLoading} size={onProfile ? BAR_H - 8 : BAR_H - 2} />
          </View>
          <View style={styles.menuBadge} pointerEvents="none">
            <Ionicons name="menu" size={13} color={softUI.textPrimary} />
          </View>
        </TabBarCircleButton>
        {unread > 0 ? (
          <View style={{ position: 'absolute', top: 0, right: 0 }} pointerEvents="none">
            <TabDot color={t.colors.danger} />
          </View>
        ) : null}
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={[styles.menu, { bottom: Math.max(insets.bottom, spacing(3)) + BAR_H + spacing(4) }]}>
            {items.map((it, i) => (
              <Pressable
                key={it.href}
                accessibilityRole="button"
                accessibilityLabel={it.count ? `${it.label}, ${it.count} sin leer` : it.label}
                onPress={() => {
                  setOpen(false);
                  router.push(it.href as never);
                }}
                style={({ pressed }) => [
                  styles.menuRow,
                  i > 0 && styles.menuDivider,
                  pressed && { backgroundColor: softUI.bgCardHover },
                ]}
              >
                <Ionicons name={it.icon} size={20} color={softUI.textPrimary} />
                <Text style={styles.menuLabel}>{it.label}</Text>
                {it.count ? (
                  <View style={styles.menuCount}>
                    <Text style={styles.menuCountText}>{it.count > 99 ? '99+' : it.count}</Text>
                  </View>
                ) : null}
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <FloatingTabBar {...props} items={TAB_ITEMS} trailing={({ routeName }) => <TabMenu onProfile={routeName === 'settings'} />} />}
    >
      <Tabs.Screen name="chats" options={{ title: 'Muro' }} />
      <Tabs.Screen name="events" options={{ title: 'Eventos' }} />
      <Tabs.Screen name="posts" options={{ title: 'Posts', href: null }} />
      <Tabs.Screen name="jobs" options={{ title: 'Trabajos', href: null }} />
      <Tabs.Screen name="settings" options={{ title: 'Perfil' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // El avatar llena casi todo el círculo; en tu perfil, aro blanco.
  profileItem: {
    width: BAR_H - 2,
    height: BAR_H - 2,
    borderRadius: BAR_H / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileItemOn: {
    borderWidth: 2,
    borderColor: softUI.textPrimary,
  },
  menuBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: softUI.bgCardHover,
    borderWidth: 2,
    borderColor: softUI.bgMain,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    flex: 1,
    backgroundColor: `${softUI.bgMain}99`,
  },
  menu: {
    position: 'absolute',
    right: spacing(4),
    minWidth: 240,
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3.5),
  },
  menuDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: softUI.dividerSoft,
  },
  menuLabel: {
    flex: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  menuCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuCountText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    color: softUI.bgMain,
  },
});
