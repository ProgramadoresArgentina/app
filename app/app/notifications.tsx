/**
 * Centro de notificaciones: menciones, recordatorios de eventos, empleos y
 * posts, persistidos en la tabla `notifications` (independiente del push).
 * Arriba "Nuevas" (las que no habías visto al entrar, destacadas en cards);
 * al abrir la pantalla se marcan vistas (se apaga el punto rojo del avatar).
 * Abajo "Vistas", más apagadas.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { differenceInCalendarDays } from 'date-fns';

import { ErrorBanner } from '@/components/ui';
import { Skeleton } from '@/components/Effects';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { errorMessage } from '@/features/community/hooks';
import {
  useMarkAllNotificationsRead,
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
  like: { icon: 'heart', color: palette.rojo, label: 'Me gusta' },
  comment: { icon: 'chatbubble', color: palette.avatarVioleta, label: 'Comentario' },
  digest: { icon: 'mail-open', color: palette.sol, label: 'Resumen semanal' },
};

function kindOf(type: string) {
  return KIND[type as AppNotification['type']] ?? { icon: 'notifications' as IconName, color: softUI.textSecondary, label: 'Aviso' };
}

/** "ahora" · "5 min" · "3 h" · "ayer" · "4 d" · "3 sem". */
function ago(iso: string): string {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return 'ahora';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h`;
  const d = differenceInCalendarDays(new Date(), new Date(iso));
  if (d <= 1) return 'ayer';
  if (d < 7) return `${d} d`;
  return `${Math.floor(d / 7)} sem`;
}

function NotificationRow({ item, isNew, onPress }: { item: AppNotification; isNew: boolean; onPress: () => void }) {
  const k = kindOf(item.type);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${isNew ? 'Nueva. ' : ''}${k.label}. ${item.title}. ${ago(item.created_at)}`}
      onPress={onPress}
      style={({ pressed }) => [
        isNew ? [styles.newCard, { borderColor: `${k.color}59` }] : styles.seenRow,
        pressed && { opacity: 0.7 },
      ]}
    >
      {item.actor ? (
        // Avatar de quien la generó + mini ícono del tipo abajo a la derecha.
        <View style={!isNew && { opacity: 0.75 }}>
          <KeyAvatar name={item.actor.display_name} avatarKey={item.actor.avatar_key} size={46} />
          <View style={[styles.kindBadge, { backgroundColor: isNew ? k.color : softUI.bgCardHover }]}>
            <Ionicons name={k.icon} size={11} color={isNew ? softUI.bgMain : softUI.textSecondary} />
          </View>
        </View>
      ) : (
        <View style={[styles.iconWrap, { backgroundColor: isNew ? `${k.color}2E` : softUI.bgCard }]}>
          <Ionicons name={k.icon} size={20} color={isNew ? k.color : softUI.textSecondary} />
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.metaRow}>
          <Text style={[styles.kind, { color: isNew ? k.color : softUI.textSecondary }]}>{k.label}</Text>
          <Text style={styles.time}>{ago(item.created_at)}</Text>
          {isNew ? <View style={[styles.newDot, { backgroundColor: k.color }]} /> : null}
        </View>
        <Text style={isNew ? styles.titleNew : styles.titleSeen} numberOfLines={2}>
          {item.title}
        </Text>
        {item.body ? (
          <Text style={styles.body} numberOfLines={2}>
            {item.body}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const notifications = useNotifications();
  const markAllRead = useMarkAllNotificationsRead();
  const all = notifications.data ?? [];

  // Las que no habías visto al entrar quedan como "Nuevas" durante esta
  // visita; en la base se marcan vistas enseguida (se apaga el punto rojo).
  const [newIds, setNewIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (newIds || !notifications.data) return;
    const unseen = notifications.data.filter((n) => !n.read_at).map((n) => n.id);
    setNewIds(new Set(unseen));
    if (unseen.length) markAllRead.mutate();
  }, [notifications.data, newIds, markAllRead]);
  // Si llega una nueva con la pantalla abierta, también va a "Nuevas".
  useEffect(() => {
    if (!newIds) return;
    const fresh = all.filter((n) => !n.read_at && !newIds.has(n.id));
    if (!fresh.length) return;
    setNewIds(new Set([...newIds, ...fresh.map((n) => n.id)]));
    markAllRead.mutate();
  }, [all, newIds, markAllRead]);

  const sections = useMemo(() => {
    const ids = newIds ?? new Set<string>();
    const fresh = all.filter((n) => ids.has(n.id));
    const seen = all.filter((n) => !ids.has(n.id));
    const out: { key: 'new' | 'seen'; title: string; data: AppNotification[] }[] = [];
    if (fresh.length) out.push({ key: 'new', title: `Nuevas · ${fresh.length}`, data: fresh });
    if (seen.length) out.push({ key: 'seen', title: fresh.length ? 'Vistas' : 'Ya viste todo', data: seen });
    return out;
  }, [all, newIds]);

  const openNotification = (item: AppNotification) => {
    // La que abriste deja de estar en "Nuevas": al volver ya figura como vista.
    setNewIds((prev) => {
      if (!prev?.has(item.id)) return prev;
      const next = new Set(prev);
      next.delete(item.id);
      return next;
    });
    if (!item.url) return;
    // Comentario / mención en una publicación: abrir y llevar al comentario
    // (por id si la URL lo trae; si no, por autor + hora de la notificación).
    const wall = item.url.match(/^\/wall\/([0-9a-f-]{36})(?:\?comment=([0-9a-f-]{36}))?$/i);
    if (wall && (item.type === 'comment' || item.type === 'mention')) {
      router.push({
        pathname: '/wall/[id]',
        params: { id: wall[1]!, ...(wall[2] ? { comment: wall[2] } : {}), ...(item.actor ? { actor: item.actor.id, at: item.created_at } : {}) },
      });
      return;
    }
    router.push(item.url as never);
  };

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.topBar, { paddingTop: insets.top + spacing(2) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={() => router.back()} style={styles.round}>
          <Ionicons name="chevron-back" size={22} color={softUI.textPrimary} />
        </Pressable>
      </View>
      <Text style={styles.bigTitle} accessibilityRole="header">
        Notificaciones
      </Text>

      {notifications.isError ? (
        <ErrorBanner
          message={`No pudimos cargar tus notificaciones: ${errorMessage(notifications.error)}`}
          onRetry={() => notifications.refetch()}
        />
      ) : notifications.isLoading ? (
        <View style={{ padding: spacing(4), gap: spacing(3) }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} style={{ height: 78, borderRadius: 20 }} />
          ))}
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingHorizontal: spacing(4), paddingBottom: insets.bottom + spacing(8) }}
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHead}>
              {section.key === 'new' ? <View style={styles.sectionDot} /> : (
                <Ionicons name="checkmark-done" size={16} color={softUI.textSecondary} />
              )}
              <Text style={[styles.section, section.key === 'new' && { color: softUI.textPrimary }]}>{section.title}</Text>
            </View>
          )}
          renderItem={({ item, section }) => (
            <NotificationRow item={item} isNew={section.key === 'new'} onPress={() => openNotification(item)} />
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Ionicons name="notifications-outline" size={30} color={softUI.textSecondary} />
              </View>
              <Text style={styles.emptyTitle}>Sin notificaciones</Text>
              <Text style={styles.emptyText}>
                Acá vas a ver seguidores nuevos, menciones, posts y recordatorios de eventos.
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
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 30,
    letterSpacing: -0.6,
    color: softUI.textPrimary,
    paddingHorizontal: spacing(5),
    marginTop: spacing(4),
    marginBottom: spacing(1),
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    marginTop: spacing(5),
    marginBottom: spacing(3),
    marginLeft: spacing(1),
  },
  sectionDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.rojo,
  },
  section: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  newCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(3),
    padding: spacing(4),
    marginBottom: spacing(2.5),
    borderRadius: 22,
    borderWidth: 1,
    backgroundColor: softUI.bgCard,
  },
  seenRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(3),
    paddingHorizontal: spacing(1),
    paddingVertical: spacing(3),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: softUI.dividerSoft,
  },
  kindBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: softUI.bgMain,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
  },
  kind: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
  },
  time: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
    marginLeft: 'auto',
  },
  newDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  titleNew: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    color: softUI.textPrimary,
  },
  titleSeen: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    lineHeight: 20,
    color: softUI.textSecondary,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: softUI.textSecondary,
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
