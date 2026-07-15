/**
 * Centro de notificaciones: recordatorios de eventos guardados y avisos de
 * empleo, persistidos en la tabla `notifications` (independiente del push,
 * que puede no llegar en Expo Go o con permisos denegados).
 */
import React from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { formatDistanceToNowStrict } from 'date-fns';
import { es } from 'date-fns/locale';

import { Body, Centered, ErrorBanner } from '@/components/ui';
import { CoinLoader } from '@/components/CoinLoader';
import { BackButton, HeaderActionButton, PageHeader } from '@/components/PageHeader';
import { errorMessage } from '@/features/community/hooks';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  type AppNotification,
} from '@/features/notifications/hooks';
import { fonts, softUI, spacing, useTheme } from '@/theme';

function iconFor(type: AppNotification['type']): React.ComponentProps<typeof Ionicons>['name'] {
  if (type === 'event_reminder') return 'calendar-outline';
  return 'briefcase-outline';
}

function NotificationRow({
  item,
  onPress,
}: {
  item: AppNotification;
  onPress: () => void;
}) {
  const unread = !item.read_at;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.title}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: spacing(3),
        paddingHorizontal: spacing(4),
        paddingVertical: spacing(3),
        backgroundColor: unread ? softUI.bgCardHover : 'transparent',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          width: 8,
          alignItems: 'center',
          paddingTop: 4,
        }}
      >
        {unread ? <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: softUI.accent }} /> : null}
      </View>
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: softUI.bgCard,
          borderWidth: 1,
          borderColor: softUI.borderSoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={iconFor(item.type)} size={17} color={unread ? softUI.accent : softUI.iconMuted} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{
            fontFamily: unread ? fonts.bodyMedium : fonts.body,
            fontSize: 14,
            color: softUI.textPrimary,
          }}
          numberOfLines={2}
        >
          {item.title}
        </Text>
        {item.body ? (
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: softUI.textSecondary }} numberOfLines={2}>
            {item.body}
          </Text>
        ) : null}
        <Text style={{ fontFamily: fonts.body, fontSize: 11.5, color: softUI.textSecondary, marginTop: 2 }}>
          {formatDistanceToNowStrict(new Date(item.created_at), { addSuffix: true, locale: es })}
        </Text>
      </View>
    </Pressable>
  );
}

export default function NotificationsScreen() {
  const t = useTheme();
  const router = useRouter();
  const notifications = useNotifications();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const unreadCount = (notifications.data ?? []).filter((n) => !n.read_at).length;

  const openNotification = (item: AppNotification) => {
    if (!item.read_at) markRead.mutate(item.id);
    if (item.url) router.push(item.url as never);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <BackButton onPress={() => router.back()} />
      <PageHeader
        title="Notificaciones"
        rightActions={
          unreadCount > 0 ? (
            <HeaderActionButton
              icon="checkmark-done-outline"
              accessibilityLabel="Marcar todas como leídas"
              onPress={() => markAllRead.mutate()}
            />
          ) : undefined
        }
      />

      {notifications.isLoading ? (
        <Centered>
          <CoinLoader size={90} />
          <Body muted>Cargando notificaciones…</Body>
        </Centered>
      ) : notifications.isError ? (
        <ErrorBanner
          message={`No pudimos cargar tus notificaciones: ${errorMessage(notifications.error)}`}
          onRetry={() => notifications.refetch()}
        />
      ) : (
        <FlatList
          data={notifications.data ?? []}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <NotificationRow item={item} onPress={() => openNotification(item)} />
          )}
          ListEmptyComponent={
            <Centered>
              <Text style={{ fontSize: 40 }}>🔔</Text>
              <Body muted style={{ textAlign: 'center' }}>
                Todavía no tenés notificaciones.{'\n'}Te avisamos acá los recordatorios de eventos y los empleos.
              </Body>
            </Centered>
          }
          contentContainerStyle={{ flexGrow: 1, paddingVertical: spacing(2), paddingBottom: spacing(14) }}
        />
      )}
    </View>
  );
}
