import React, { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Body, Centered, ErrorBanner, Screen, Title } from '@/components/ui';
import { fonts, spacing, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import { useAllEvents, useMyRsvps, useToggleRsvp } from '@/features/events/hooks';
import { useMediaUrl } from '@/lib/media';
import type { Event } from '@/lib/types';

const EVENT_COVER_COLORS: [string, string][] = [
  ['#1A3A5C', '#0E4D92'],
  ['#1C3A2A', '#1B7A4B'],
  ['#3A1C1C', '#8B2E2E'],
  ['#2A1C3A', '#6B3FA0'],
  ['#1C2E3A', '#1B6B8B'],
];

function coverGradient(id: string): [string, string] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return EVENT_COVER_COLORS[h % EVENT_COVER_COLORS.length] ?? EVENT_COVER_COLORS[0]!;
}

function EventCover({ coverKey, id, height = 140 }: { coverKey: string | null; id: string; height?: number }) {
  const { url } = useMediaUrl(coverKey);
  const grad = coverGradient(id);
  if (url) {
    return <Image source={{ uri: url }} style={{ width: '100%', height }} contentFit="cover" />;
  }
  return (
    <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: '100%', height }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="calendar-outline" size={36} color="rgba(255,255,255,0.3)" />
      </View>
    </LinearGradient>
  );
}

function RsvpButton({
  event,
  rsvps,
  onToggle,
  loading,
}: {
  event: Event;
  rsvps: { event_id: string; notify: boolean }[];
  onToggle: (eventId: string, notify: boolean) => void;
  loading: boolean;
}) {
  const t = useTheme();
  const rsvp = rsvps.find((r) => r.event_id === event.id);
  const isNotifying = rsvp?.notify ?? false;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isNotifying ? 'Cancelar aviso' : 'Avisarme 1 hora antes'}
      onPress={() => onToggle(event.id, !isNotifying)}
      disabled={loading}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing(1.5),
        backgroundColor: isNotifying ? t.colors.primary : t.colors.surfaceHigh,
        borderRadius: 999,
        paddingHorizontal: spacing(3),
        paddingVertical: spacing(1.5),
        borderWidth: isNotifying ? 0 : 1,
        borderColor: t.colors.border,
      }}
    >
      <Ionicons
        name={isNotifying ? 'notifications' : 'notifications-outline'}
        size={14}
        color={isNotifying ? '#0E1116' : t.colors.text}
      />
      <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: isNotifying ? '#0E1116' : t.colors.text }}>
        {isNotifying ? 'Avisado ✓' : 'Avisarme'}
      </Text>
    </Pressable>
  );
}

function EventCard({
  event,
  rsvps,
  onToggleRsvp,
  rsvpLoading,
}: {
  event: Event;
  rsvps: { event_id: string; notify: boolean }[];
  onToggleRsvp: (eventId: string, notify: boolean) => void;
  rsvpLoading: boolean;
}) {
  const t = useTheme();
  const starts = new Date(event.starts_at);

  return (
    <View style={{
      backgroundColor: t.colors.surface,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: t.colors.border,
      overflow: 'hidden',
    }}>
      <EventCover coverKey={event.cover_key} id={event.id} height={140} />

      {/* Date badge overlay */}
      <View style={{
        position: 'absolute',
        top: spacing(2),
        left: spacing(2),
        backgroundColor: t.colors.primary,
        borderRadius: 10,
        paddingHorizontal: spacing(2),
        paddingVertical: spacing(1),
        alignItems: 'center',
        minWidth: 52,
      }}>
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 18, color: '#0E1116', lineHeight: 22 }}>
          {format(starts, 'd')}
        </Text>
        <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 10, color: '#0E1116', textTransform: 'uppercase', letterSpacing: 0.5 }}>
          {format(starts, 'MMM', { locale: es })}
        </Text>
      </View>

      <View style={{ padding: spacing(3), gap: spacing(2) }}>
        <Text style={{ fontFamily: fonts.displayMedium, fontSize: 16, color: t.colors.text }} numberOfLines={2}>
          {event.title}
        </Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2), flexWrap: 'wrap' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="time-outline" size={13} color={t.colors.textMuted} />
            <Body muted style={{ fontSize: 13 }}>
              {format(starts, "EEEE d 'de' MMMM 'a las' HH:mm", { locale: es })}
            </Body>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons
            name={event.is_online ? 'globe-outline' : 'location-outline'}
            size={13}
            color={t.colors.textMuted}
          />
          <Body muted style={{ fontSize: 13 }}>
            {event.is_online
              ? 'Online'
              : [event.province, event.location].filter(Boolean).join(' · ') || 'Presencial'}
          </Body>
        </View>

        {event.description ? (
          <Body muted style={{ fontSize: 14, lineHeight: 20 }} numberOfLines={3}>
            {event.description}
          </Body>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing(1) }}>
          {event.is_online && event.link ? (
            <Text
              style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: t.colors.primary }}
              numberOfLines={1}
            >
              {event.link}
            </Text>
          ) : <View />}
          <RsvpButton event={event} rsvps={rsvps} onToggle={onToggleRsvp} loading={rsvpLoading} />
        </View>
      </View>
    </View>
  );
}

export default function AllEventsScreen() {
  const t = useTheme();
  const router = useRouter();
  const profile = useSession((s) => s.profile);
  const province = profile?.province;
  const isFiltered = !!(province && province !== 'Argentina');

  const events = useAllEvents(province);
  const rsvpsQuery = useMyRsvps();
  const toggleRsvp = useToggleRsvp();

  const allItems = useMemo(
    () => events.data?.pages.flatMap((p) => p.items) ?? [],
    [events.data]
  );

  const rsvps = useMemo(
    () => (rsvpsQuery.data ?? []).map((r) => ({ event_id: r.event_id, notify: r.notify })),
    [rsvpsQuery.data]
  );

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: 'Eventos',
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Crear evento"
              onPress={() => router.push('/events/new')}
              hitSlop={8}
              style={{ paddingHorizontal: spacing(1) }}
            >
              <Ionicons name="add" size={26} color={t.colors.primary} />
            </Pressable>
          ),
        }}
      />

      {isFiltered ? (
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing(2),
          paddingHorizontal: spacing(4),
          paddingVertical: spacing(2),
          backgroundColor: t.colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: t.colors.border,
        }}>
          <Ionicons name="location" size={14} color={t.colors.primary} />
          <Body style={{ fontSize: 13 }}>
            Eventos en <Text style={{ fontFamily: fonts.bodyMedium, color: t.colors.primary }}>{province}</Text>
            {' '}+ online
          </Body>
        </View>
      ) : null}

      {events.isError ? (
        <ErrorBanner
          message={`No pudimos cargar los eventos: ${events.error?.message ?? ''}`}
          onRetry={() => events.refetch()}
        />
      ) : null}

      <FlatList
        data={allItems}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: spacing(4), gap: spacing(3), paddingBottom: spacing(20) }}
        ListEmptyComponent={
          events.isLoading ? (
            <Centered>
              <ActivityIndicator color={t.colors.primary} />
              <Body muted>Cargando eventos…</Body>
            </Centered>
          ) : (
            <Centered>
              <Title style={{ fontSize: 18 }}>Sin eventos próximos</Title>
              <Body muted style={{ textAlign: 'center' }}>
                {isFiltered
                  ? `No hay eventos en ${province} por ahora. ¡Sé el primero en crear uno!`
                  : '¡Sé el primero en crear un evento para la comunidad! Tocá el + de arriba.'}
              </Body>
            </Centered>
          )
        }
        onEndReached={() => {
          if (events.hasNextPage && !events.isFetchingNextPage) {
            void events.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          events.isFetchingNextPage ? (
            <View style={{ paddingVertical: spacing(4), alignItems: 'center' }}>
              <ActivityIndicator color={t.colors.primary} />
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <EventCard
            event={item}
            rsvps={rsvps}
            onToggleRsvp={(eventId, notify) => toggleRsvp.mutate({ eventId, notify })}
            rsvpLoading={toggleRsvp.isPending}
          />
        )}
      />
    </Screen>
  );
}
