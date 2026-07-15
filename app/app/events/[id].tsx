/**
 * Detalle de un evento: hero con el mismo lenguaje visual de la card
 * (gradiente electric-blue + blobs), descripción completa, link y la
 * lista completa de quiénes lo guardaron.
 */
import React, { useMemo, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { LinearGradient } from 'expo-linear-gradient';

import { Body, Centered, ErrorBanner } from '@/components/ui';
import { CoinLoader } from '@/components/CoinLoader';
import { BackButton, PageHeader } from '@/components/PageHeader';
import { UserRow } from '@/features/community/components/UserRow';
import { ShareToChatSheet } from '@/features/chat/components/ShareToChatSheet';
import { useSession } from '@/stores/session';
import { fonts, softUI, spacing, useTheme } from '@/theme';
import {
  useDeleteEvent,
  useEvent,
  useEventSavers,
  useMyRsvps,
  useToggleRsvp,
} from '@/features/events/hooks';

const EVENT_GRADIENTS: [string, string][] = [
  ['#155EEF', '#1849A9'],
  ['#2E5CFF', '#7B2FF7'],
  ['#0B84FF', '#0047AB'],
  ['#3A6FF7', '#6C3FE0'],
  ['#1471FF', '#2542C8'],
];

function eventGradient(id: string): [string, string] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return EVENT_GRADIENTS[h % EVENT_GRADIENTS.length] ?? EVENT_GRADIENTS[0]!;
}

function eventShareBody(event: { title: string; starts_at: string; is_online: boolean; province: string | null; location: string | null; link: string | null; id: string }): string {
  const starts = new Date(event.starts_at);
  const lines = [
    `📅 ${event.title}`,
    `🗓 ${format(starts, "EEEE d 'de' MMMM, HH:mm 'hs'", { locale: es })}`,
    event.is_online
      ? '📍 Online'
      : `📍 ${[event.province, event.location].filter(Boolean).join(' · ') || 'Presencial'}`,
  ];
  if (event.link) lines.push(event.link);
  lines.push('paapp://events');
  return lines.join('\n');
}

export default function EventDetailScreen() {
  const t = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession((s) => s.session?.user.id);

  const event = useEvent(id);
  const rsvpsQuery = useMyRsvps();
  const toggleRsvp = useToggleRsvp();
  const deleteEvent = useDeleteEvent();
  const savers = useEventSavers(useMemo(() => (id ? [id] : []), [id]));
  const [shareOpen, setShareOpen] = useState(false);

  const isSaved = (rsvpsQuery.data ?? []).some((r) => r.event_id === id && r.notify);
  const isOwner = !!event.data && event.data.created_by === userId;
  const list = savers.data?.get(id ?? '') ?? [];

  const confirmDelete = () => {
    if (!event.data) return;
    Alert.alert(
      'Eliminar evento',
      `¿Eliminar "${event.data.title}"? Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => deleteEvent.mutate(event.data!.id, { onSuccess: () => router.back() }),
        },
      ]
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <Stack.Screen options={{ headerShown: false }} />
      <BackButton onPress={() => router.back()} />
      <PageHeader
        rightActions={
          event.data ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Más opciones"
              onPress={() => {
                const buttons: Array<{ text: string; style?: 'default' | 'destructive' | 'cancel'; onPress?: () => void }> = [
                  { text: 'Compartir en un chat', onPress: () => setShareOpen(true) },
                ];
                if (isOwner) buttons.push({ text: 'Eliminar evento', style: 'destructive', onPress: confirmDelete });
                buttons.push({ text: 'Cancelar', style: 'cancel' });
                Alert.alert(event.data!.title, undefined, buttons);
              }}
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: 'rgba(255,255,255,0.14)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.22)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="ellipsis-vertical" size={17} color="#fff" />
            </Pressable>
          ) : undefined
        }
      />

      {event.isLoading ? (
        <Centered>
          <CoinLoader size={90} />
          <Body muted>Cargando evento…</Body>
        </Centered>
      ) : event.isError || !event.data ? (
        <ErrorBanner message="No pudimos cargar este evento." onRetry={() => event.refetch()} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing(4), gap: spacing(4), paddingBottom: spacing(10) }}>
          <EventHero
            event={event.data}
            isSaved={isSaved}
            onToggleSave={() => toggleRsvp.mutate({ eventId: event.data!.id, notify: !isSaved })}
            savedTotal={list.length}
          />

          {event.data.description ? (
            <View style={{ gap: spacing(1.5) }}>
              <SectionLabel>Descripción</SectionLabel>
              <Text style={{ fontFamily: fonts.body, fontSize: 14.5, lineHeight: 21, color: t.colors.text }}>
                {event.data.description}
              </Text>
            </View>
          ) : null}

          {event.data.is_online && event.data.link ? (
            <View style={{ gap: spacing(1.5) }}>
              <SectionLabel>Link del evento</SectionLabel>
              <Pressable onPress={() => void Linking.openURL(event.data!.link!)}>
                <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 14, color: softUI.accent }} numberOfLines={1}>
                  {event.data.link}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <View style={{ gap: spacing(1.5) }}>
            <SectionLabel>{`Guardaron este evento · ${list.length}`}</SectionLabel>
            {list.length === 0 ? (
              <Body muted style={{ fontSize: 13.5 }}>Todavía nadie guardó este evento.</Body>
            ) : (
              <View style={{ backgroundColor: t.colors.surface, borderRadius: 16, borderWidth: 1, borderColor: softUI.borderSoft }}>
                {list.map((s) => (
                  <UserRow
                    key={s.id}
                    user={s}
                    onPress={() => router.push(`/user/${s.id}`)}
                    accessibilityLabel={`Ver perfil de ${s.display_name}`}
                  />
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {event.data ? (
        <ShareToChatSheet
          visible={shareOpen}
          onClose={() => setShareOpen(false)}
          body={eventShareBody(event.data)}
        />
      ) : null}
    </View>
  );
}

function SectionLabel({ children }: { children: string }) {
  const t = useTheme();
  return (
    <Text style={{ fontFamily: fonts.pixel, fontSize: 9, color: t.colors.textMuted, textTransform: 'uppercase', letterSpacing: 1 }}>
      {children}
    </Text>
  );
}

function EventHero({
  event,
  isSaved,
  onToggleSave,
  savedTotal,
}: {
  event: { id: string; title: string; starts_at: string; is_online: boolean; province: string | null; location: string | null };
  isSaved: boolean;
  onToggleSave: () => void;
  savedTotal: number;
}) {
  const starts = new Date(event.starts_at);
  const [gTop, gBottom] = eventGradient(event.id);
  return (
    <View style={{ borderRadius: 24, overflow: 'hidden' }}>
      <LinearGradient colors={[gTop, gBottom]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: spacing(4.5), gap: spacing(3) }}>
        <View pointerEvents="none" style={{ position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(255,255,255,0.07)', top: -80, right: -60 }} />
        <View pointerEvents="none" style={{ position: 'absolute', width: 130, height: 130, borderRadius: 65, backgroundColor: 'rgba(255,255,255,0.06)', bottom: -50, left: -30 }} />

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) }}>
          <View style={{ backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 12, paddingHorizontal: spacing(2.5), paddingVertical: spacing(1.5), alignItems: 'center', minWidth: 48 }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 17, color: '#fff', lineHeight: 19 }}>{format(starts, 'd')}</Text>
            <Text style={{ fontFamily: fonts.pixel, fontSize: 8, color: 'rgba(255,255,255,0.85)' }}>{format(starts, 'HH:mm')}</Text>
          </View>
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: 'rgba(255,255,255,0.85)', flex: 1 }}>
            {format(starts, "EEEE d 'de' MMMM", { locale: es })}
          </Text>
        </View>

        <Text style={{ fontFamily: fonts.display, fontSize: 22, lineHeight: 27, color: '#fff' }}>
          {event.title}
        </Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name={event.is_online ? 'globe-outline' : 'location-outline'} size={13} color="rgba(255,255,255,0.85)" />
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>
            {event.is_online ? 'Online' : [event.province, event.location].filter(Boolean).join(' · ') || 'Presencial'}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isSaved ? 'Quitar de guardados' : 'Guardar evento: te avisamos 1 hora antes'}
          onPress={onToggleSave}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: spacing(1.5),
            backgroundColor: isSaved ? 'rgba(255,255,255,0.2)' : '#fff',
            borderWidth: isSaved ? 1 : 0,
            borderColor: 'rgba(255,255,255,0.5)',
            borderRadius: 999,
            paddingVertical: spacing(2.5),
            marginTop: spacing(1),
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Ionicons name={isSaved ? 'bookmark' : 'bookmark-outline'} size={16} color={isSaved ? '#fff' : gBottom} />
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 14, color: isSaved ? '#fff' : gBottom }}>
            {isSaved ? `Guardado · ${savedTotal}` : 'Guardar evento'}
          </Text>
        </Pressable>
      </LinearGradient>
    </View>
  );
}
