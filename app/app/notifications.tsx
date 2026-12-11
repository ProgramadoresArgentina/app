/**
 * Centro de notificaciones: menciones, recordatorios de eventos, empleos y
 * posts, persistidos en la tabla `notifications` (independiente del push).
 * Agrupadas por Hoy / Ayer / Esta semana / Antes, con filtro "Sin leer".
 */
import React, { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { differenceInCalendarDays, formatDistanceToNowStrict } from 'date-fns';
import { es } from 'date-fns/locale';

import { ErrorBanner } from '@/components/ui';
import { Skeleton } from '@/components/Effects';
import { errorMessage } from '@/features/community/hooks';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  type AppNotification,
} from '@/features/notifications/hooks';
import { fonts, palette, softUI, spacing } from '@/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const KIND: Record<AppNotification['type'], { icon: IconName; color: string; label: string }> = {
  mention: { icon: 'at', color: palette.feedAzul, label: 'Mención' },
  event_reminder: { icon: 'calendar', color: palette.eventoBloque, label: 'Evento' },
  job_match: { icon: 'sparkles', color: palette.verde, label: 'Trabajo para vos' },
  job_broadcast: { icon: 'briefcase', color: palette.verde, label: 'Trabajo' },
  post: { icon: 'newspaper', color: palette.naranja, label: 'Post' },
  follow: { icon: 'person-add', color: palette.celeste, label: 'Seguidor' },
};

function kindOf(type: string) {
  return KIND[type as AppNotification['type']] ?? { icon: 'notifications' as IconName, color: softUI.textSecondary, label: 'Aviso' };
}

function NotificationRow({ item, onPress }: { item: AppNotification; onPress: () => void }) {
  const unread = !item.read_at;
  const k = kindOf(item.type);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'Sin leer. ' : ''}${item.title}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.iconWrap, { backgroundColor: `${k.color}26` }]}>
        <Ionicons name={k.icon} size={19} color={k.color} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.metaRow}>
          <Text style={[styles.kind, { color: k.color }]}>{k.label}</Text>
          <Text style={styles.time}>
            · {formatDistanceToNowStrict(new Date(item.created_at), { locale: es })}
          </Text>
        </View>
        <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={2}>
          {item.title}
        </Text>
        {item.body ? (
          <Text style={styles.body} numberOfLines={2}>
            {item.body}
          </Text>
        ) : null}
      </View>
      {unread ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

function sectionTitle(iso: string): string {
  const d = differenceInCalendarDays(new Date(), new Date(iso));
  if (d <= 0) return 'Hoy';
  if (d === 1) return 'Ayer';
  if (d < 7) return 'Esta semana';
  return 'Antes';
}

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const notifications = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const [onlyUnread, setOnlyUnread] = useState(false);

  const all = notifications.data ?? [];
  const unreadCount = all.filter((n) => !n.read_at).length;

  const sections = useMemo(() => {
    const list = onlyUnread ? all.filter((n) => !n.read_at) : all;
    const out: { title: string; data: AppNotification[] }[] = [];
    for (const n of list) {
      const title = sectionTitle(n.created_at);
      const last = out[out.length - 1];
      if (last && last.title === title) last.data.push(n);
      else out.push({ title, data: [n] });
    }
    return out;
  }, [all, onlyUnread]);

  const openNotification = (item: AppNotification) => {
    if (!item.read_at) markRead.mutate(item.id);
    if (item.url) router.push(item.url as never);
  };

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.topBar, { paddingTop: insets.top + spacing(2) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={() => router.back()} style={styles.round}>
          <Ionicons name="chevron-back" size={22} color={softUI.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle}>Notificaciones</Text>
        {unreadCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Marcar todas como leídas"
            onPress={() => markAllRead.mutate()}
            style={styles.round}
          >
            <Ionicons name="checkmark-done" size={20} color={softUI.textPrimary} />
          </Pressable>
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      <View style={styles.filters}>
        {[
          { key: false, label: 'Todas' },
          { key: true, label: 'Sin leer', count: unreadCount },
        ].map((f) => {
          const sel = onlyUnread === f.key;
          return (
            <Pressable
              key={f.label}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              onPress={() => setOnlyUnread(f.key)}
              style={[styles.chip, sel && styles.chipOn]}
            >
              <Text style={[styles.chipText, sel && styles.chipTextOn]}>{f.label}</Text>
              {f.count ? (
                <View style={styles.chipBadge}>
                  <Text style={styles.chipBadgeText}>{f.count > 99 ? '+99' : f.count}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {notifications.isError ? (
        <ErrorBanner
          message={`No pudimos cargar tus notificaciones: ${errorMessage(notifications.error)}`}
          onRetry={() => notifications.refetch()}
        />
      ) : notifications.isLoading ? (
        <View style={{ padding: spacing(4), gap: spacing(3) }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} style={{ height: 72, borderRadius: 18 }} />
          ))}
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingHorizontal: spacing(4), paddingBottom: insets.bottom + spacing(8) }}
          renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
          renderItem={({ item, index, section }) => (
            <View
              style={[
                styles.groupItem,
                index === 0 && styles.groupFirst,
                index === section.data.length - 1 && styles.groupLast,
              ]}
            >
              {index > 0 ? <View style={styles.sep} /> : null}
              <NotificationRow item={item} onPress={() => openNotification(item)} />
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Ionicons name="notifications-outline" size={30} color={softUI.textSecondary} />
              </View>
              <Text style={styles.emptyTitle}>{onlyUnread ? 'Estás al día' : 'Sin notificaciones'}</Text>
              <Text style={styles.emptyText}>
                {onlyUnread
                  ? 'No tenés notificaciones sin leer.'
                  : 'Acá vas a ver menciones, recordatorios de eventos y ofertas de trabajo.'}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(2),
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
  },
  filters: {
    flexDirection: 'row',
    gap: spacing(2),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(2),
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: spacing(4),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.bgCard,
  },
  chipOn: {
    backgroundColor: softUI.accent,
  },
  chipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  chipTextOn: {
    color: softUI.bgMain,
  },
  chipBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: palette.rojo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipBadgeText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    color: palette.blanco,
  },
  section: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    color: softUI.textSecondary,
    marginTop: spacing(5),
    marginBottom: spacing(2),
    marginLeft: spacing(1),
  },
  groupItem: {
    backgroundColor: softUI.bgCard,
  },
  groupFirst: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: spacing(1),
  },
  groupLast: {
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    paddingBottom: spacing(1),
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: softUI.dividerSoft,
    marginLeft: spacing(4) + 44 + spacing(3),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  kind: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
  },
  time: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
    marginLeft: 4,
  },
  title: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    lineHeight: 20,
    color: softUI.textSecondary,
  },
  titleUnread: {
    fontFamily: fonts.bodyMedium,
    color: softUI.textPrimary,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: softUI.textSecondary,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: palette.feedAzul,
    marginTop: 6,
  },
  empty: {
    alignItems: 'center',
    gap: spacing(3),
    marginTop: spacing(10),
    paddingHorizontal: spacing(8),
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: softUI.textSecondary,
    textAlign: 'center',
  },
});
