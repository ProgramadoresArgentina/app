import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BAR_H, FloatingTabBar, TabBarCircleButton, type TabItemConfig } from '@/components/FloatingTabBar';
import { Avatar } from '@/components/ui';
import { useNotifications } from '@/features/notifications/hooks';
import { useChats } from '@/features/chat/useChats';
import { useFollowingIds } from '@/features/social/hooks';
import { useUnseenCounts } from '@/features/social/seen';
import { useMediaUrl } from '@/lib/media';
import { useSession } from '@/stores/session';
import { fonts, palette, softUI, spacing } from '@/theme';

// Orden = orden en la barra. Posts (editorial) sigue oculto; su ruta existe
// para los links de notificaciones.
const TAB_ITEMS: Record<string, TabItemConfig> = {
  chats: {
    label: 'Muro',
    icon: 'home-outline',
    iconActive: 'home',
    badge: <WallUnseenBadge />,
  },
  inbox: { label: 'Chats', icon: 'chatbubbles-outline', iconActive: 'chatbubbles', badge: <ChatsUnreadBadge /> },
  events: { label: 'Eventos', icon: 'calendar-outline', iconActive: 'calendar' },
  // Trabajos: oculto del menú por ahora (la ruta sigue existiendo).
  // Perfil no va en la pill: vive en el círculo de la derecha (tu avatar).
  // Badges: Muro (publicaciones sin ver) y Chats (sin leer). Eventos no lleva.
};

/** Publicaciones que todavía no viste en el Muro (las mismas que cuenta la tab "Todos"). */
function WallUnseenBadge() {
  const following = useFollowingIds();
  const unseen = useUnseenCounts(following.data);
  return <CountBadge n={unseen.all} label="publicaciones sin ver" />;
}

/** Cantidad de chats con mensajes sin leer (sin contar los silenciados). */
function ChatsUnreadBadge() {
  const chats = useChats();
  const now = Date.now();
  const n = (chats.data ?? []).filter(
    (c) => c.membership.unread_count > 0 && !(c.membership.muted_until && new Date(c.membership.muted_until).getTime() > now)
  ).length;
  return <CountBadge n={n} label="chats sin leer" />;
}

/** Badge rojo con número para los ítems de la barra. */
function CountBadge({ n, label }: { n: number; label: string }) {
  if (!n) return null;
  return (
    <View style={styles.chatsBadge} accessibilityLabel={`${n} ${label}`}>
      <Text style={styles.chatsBadgeText}>{n > 99 ? '99+' : n}</Text>
    </View>
  );
}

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
        <TabBarCircleButton
          bare
          accessibilityLabel={unread > 0 ? `Tu perfil y menú, ${unread} notificaciones sin leer` : 'Tu perfil y menú'}
          onPress={() => {
            setOpen(true);
            void notifications.refetch();
          }}
        >
          {/* Tu avatar llenando el círculo (aro blanco si estás en tu perfil) + ícono de menú. */}
          <View style={[styles.profileItem, onProfile && styles.profileItemOn]}>
            <Avatar name={profile?.display_name ?? '?'} uri={avatar.url} loading={avatar.isLoading} size={onProfile ? BAR_H - 8 : BAR_H - 2} />
          </View>
          <View style={styles.menuBadge} pointerEvents="none">
            <Ionicons name="menu" size={13} color={softUI.textPrimary} />
          </View>
        </TabBarCircleButton>
        {/* Notificaciones sin leer: solo un punto de color (el número está en el menú). */}
        {unread > 0 ? (
          <View style={styles.notifDot} pointerEvents="none" accessibilityLabel={`${unread} notificaciones sin leer`} />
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

// Al abrir la app arranca en el Muro (inicio).
export const unstable_settings = { initialRouteName: 'chats' };

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <FloatingTabBar {...props} items={TAB_ITEMS} trailing={({ routeName }) => <TabMenu onProfile={routeName === 'settings'} />} />}
    >
      <Tabs.Screen name="chats" options={{ title: 'Muro' }} />
      <Tabs.Screen name="inbox" options={{ title: 'Chats' }} />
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
  chatsBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: palette.rojo,
    borderWidth: 2,
    borderColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatsBadgeText: {
    fontFamily: fonts.bodyBold,
    fontSize: 10.5,
    lineHeight: 13,
    color: softUI.textPrimary,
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
  notifDot: {
    position: 'absolute',
    top: 1,
    right: 1,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: palette.rojo,
    borderWidth: 2.5,
    borderColor: softUI.bgMain,
    // Arriba de la sombra del círculo también en Android.
    zIndex: 10,
    elevation: 12,
  },
  menuCount: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: palette.rojo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuCountText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    color: softUI.textPrimary,
  },
});
