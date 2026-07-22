/**
 * Pantalla de Eventos (compartida): vive como tab principal
 * (app/(tabs)/events.tsx) y como ruta pusheada para deep links
 * (app/events/index.tsx, p.ej. desde notificaciones paapp://events).
 * Cards estilo "vibrant electric-blue" (gradiente + blobs abstractos).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Body, Centered, ErrorBanner } from '@/components/ui';
import { CoinLoader } from '@/components/CoinLoader';
import { BackButton, HeaderActionButton, PageHeader } from '@/components/PageHeader';
import { GlobalHeaderActions } from '@/components/GlobalHeaderActions';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { ShareToChatSheet } from '@/features/chat/components/ShareToChatSheet';
import { fonts, softUI, spacing, tabAccentColors, useTheme } from '@/theme';
import { useSession } from '@/stores/session';
import {
  useAllEvents,
  useDeleteEvent,
  useEventSavers,
  useMyRsvps,
  useToggleRsvp,
  type EventSaver,
} from '@/features/events/hooks';
import type { Event } from '@/lib/types';

// Familia "electric blue": variaciones deterministas por evento, siempre
// dentro del mismo espíritu vibrante (azul → índigo → violeta).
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

// Eventos en curso ahora mismo: mismo lenguaje visual, en rojo vibrante.
const LIVE_GRADIENT: [string, string] = ['#E5384D', '#A3122A'];

/** Badge pulsante "En vivo" — reemplaza al de fecha en eventos en curso. */
function LiveBadge() {
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(withTiming(0.35, { duration: 650 }), withTiming(1, { duration: 650 })),
      -1,
      true
    );
  }, [pulse]);
  const dotStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <View style={{
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(255,255,255,0.18)',
      borderRadius: 12,
      paddingHorizontal: spacing(2.5),
      paddingVertical: spacing(1.5),
    }}>
      <Animated.View style={[{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#fff' }, dotStyle]} />
      <Text style={{ fontFamily: fonts.pixel, fontSize: 9, color: '#fff', letterSpacing: 0.5 }}>
        EN VIVO
      </Text>
    </View>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Cerca (hoy/mañana/esta semana) → nombre del día. Lejos → "20 Jul". */
function smartEventDate(date: Date): string {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfEvent = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfEvent.getTime() - startOfToday.getTime()) / 86400000);
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Mañana';
  if (diffDays > 1 && diffDays < 7) return capitalize(format(date, 'EEEE', { locale: es }));
  return `${format(date, 'd')} ${capitalize(format(date, 'MMM', { locale: es }))}`;
}

/** Formas circulares translúcidas de fondo — textura "abstract shapes". */
function CardBlobs() {
  return (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', width: 180, height: 180, borderRadius: 90, backgroundColor: 'rgba(255,255,255,0.07)', top: -70, right: -50 }} />
      <View pointerEvents="none" style={{ position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.06)', bottom: -50, left: -30 }} />
      <View pointerEvents="none" style={{ position: 'absolute', width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.09)', bottom: 34, right: 46 }} />
    </>
  );
}

/** Badge translúcido: día + mes cortos, tipo hoja de calendario. */
function CalendarBadge({ date }: { date: Date }) {
  return (
    <View style={{
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderRadius: 12,
      paddingHorizontal: spacing(2.5),
      paddingVertical: spacing(1.5),
      alignItems: 'center',
      minWidth: 48,
    }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 17, color: '#fff', lineHeight: 19 }}>
        {format(date, 'd')}
      </Text>
      <Text style={{ fontFamily: fonts.pixel, fontSize: 8, color: 'rgba(255,255,255,0.85)', letterSpacing: 0.5, textTransform: 'uppercase' }}>
        {format(date, 'MMM', { locale: es })}
      </Text>
    </View>
  );
}

/** Botón circular translúcido para las acciones del header de la card. */
function CircleIconButton({
  icon,
  onPress,
  active,
  activeColor,
  accessibilityLabel,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  active?: boolean;
  activeColor?: string;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 30,
        height: 30,
        borderRadius: 15,
        backgroundColor: active ? '#fff' : 'rgba(255,255,255,0.18)',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name={icon} size={15} color={active ? (activeColor ?? '#0047AB') : '#fff'} />
    </Pressable>
  );
}

/**
 * Fotos de quienes guardaron el evento, apiladas (hasta 4) — el 5º círculo
 * es el contador "+N" del resto. Sin nadie guardado, no muestra nada.
 */
function SavedByStack({ savers, total, size = 24 }: { savers: EventSaver[]; total: number; size?: number }) {
  if (total === 0) return null;
  const shown = savers.slice(0, 4);
  const extra = total - shown.length;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {shown.map((s, i) => (
        <View
          key={s.id}
          style={{
            marginLeft: i === 0 ? 0 : -size * 0.4,
            borderWidth: 2,
            borderColor: 'rgba(255,255,255,0.85)',
            borderRadius: 999,
          }}
        >
          <KeyAvatar name={s.display_name} avatarKey={s.avatar_key} size={size} />
        </View>
      ))}
      {extra > 0 ? (
        <View
          style={{
            marginLeft: -size * 0.4,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: 'rgba(255,255,255,0.25)',
            borderWidth: 2,
            borderColor: 'rgba(255,255,255,0.85)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: fonts.bodyMedium, fontSize: size * 0.38, color: '#fff' }}>+{extra}</Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Indica siempre dónde se está buscando: la provincia del perfil (si tiene)
 * más los eventos remotos, o toda Argentina si no hay provincia cargada.
 */
function SearchScopeBanner({ province }: { province: string | null | undefined }) {
  const router = useRouter();
  const scope = province ?? 'Toda Argentina';
  return (
    <View style={{ borderRadius: 20, overflow: 'hidden', marginBottom: spacing(1) }}>
      <LinearGradient
        colors={EVENT_GRADIENTS[0]!}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <CardBlobs />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cambiar tu provincia desde tu perfil"
          onPress={() => router.push('/settings/edit-profile')}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing(2.5),
            paddingHorizontal: spacing(3.5),
            paddingVertical: spacing(3),
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <View style={{
            width: 34, height: 34, borderRadius: 17,
            backgroundColor: 'rgba(255,255,255,0.16)',
            alignItems: 'center', justifyContent: 'center',
          }}>
            <Ionicons name="location" size={16} color="#fff" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{
              fontFamily: fonts.pixel,
              fontSize: 8,
              color: 'rgba(255,255,255,0.7)',
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}>
              Buscando eventos en
            </Text>
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 14, color: '#fff' }} numberOfLines={1}>
              {scope}{'  +  Remoto'}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 3 }}>
            <View style={{
              backgroundColor: 'rgba(255,255,255,0.18)',
              borderRadius: 999,
              paddingHorizontal: spacing(2.5),
              paddingVertical: 3,
            }}>
              <Text style={{ fontFamily: fonts.pixel, fontSize: 8, color: '#fff', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {province ? 'Tu zona' : 'Nacional'}
              </Text>
            </View>
            <Text style={{ fontFamily: fonts.body, fontSize: 10, color: 'rgba(255,255,255,0.65)' }}>
              Cambiar en tu perfil
            </Text>
          </View>
        </Pressable>
      </LinearGradient>
    </View>
  );
}

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Fila horizontal de fechas (rectángulo redondeado: día grande + mes abajo). */
function DateStrip({
  dates,
  selectedKey,
  onSelect,
}: {
  dates: Date[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  const t = useTheme();
  return (
    <FlatList
      horizontal
      data={dates}
      keyExtractor={(d) => localDayKey(d)}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing(2.5), paddingVertical: spacing(1) }}
      renderItem={({ item }) => {
        const key = localDayKey(item);
        const active = key === selectedKey;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={format(item, "d 'de' MMMM", { locale: es })}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(key)}
            style={({ pressed }) => ({
              width: 54,
              paddingVertical: spacing(2.5),
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: active ? softUI.accent : t.colors.surface,
              borderWidth: 1,
              borderColor: active ? 'transparent' : softUI.borderSoft,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Text style={{ fontFamily: fonts.display, fontSize: 18, lineHeight: 21, color: active ? softUI.bgMain : t.colors.text }}>
              {format(item, 'd')}
            </Text>
            <Text style={{
              fontFamily: fonts.pixel,
              fontSize: 9,
              letterSpacing: 0.5,
              textTransform: 'uppercase',
              color: active ? softUI.bgMain : t.colors.textMuted,
            }}>
              {format(item, 'MMM', { locale: es })}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}

/** Cuerpo del mensaje al compartir un evento en un chat. */
function eventShareBody(event: Event): string {
  const starts = new Date(event.starts_at);
  const lines = [
    `📅 ${event.title}`,
    `🗓 ${format(starts, "EEEE d 'de' MMMM, HH:mm 'hs'", { locale: es })}`,
    event.is_online
      ? '📍 Online'
      : `📍 ${[event.province, event.location].filter(Boolean).join(' · ') || 'Presencial'}`,
  ];
  if (event.link) lines.push(event.link);
  lines.push(`paapp://events/${event.id}`);
  return lines.join('\n');
}

function EventCard({
  event,
  rsvps,
  onToggleRsvp,
  rsvpLoading,
  savers,
  savedTotal,
  onOpenDetail,
  onShare,
  onDelete,
  isOwner,
  live,
}: {
  event: Event;
  rsvps: { event_id: string; notify: boolean }[];
  onToggleRsvp: (eventId: string, notify: boolean) => void;
  rsvpLoading: boolean;
  savers: EventSaver[];
  savedTotal: number;
  onOpenDetail: (event: Event) => void;
  onShare: (event: Event) => void;
  onDelete: (event: Event) => void;
  isOwner: boolean;
  /** En curso ahora mismo: gradiente rojo + badge "En vivo" en vez de la fecha. */
  live?: boolean;
}) {
  const starts = new Date(event.starts_at);
  const rsvp = rsvps.find((r) => r.event_id === event.id);
  const isSaved = rsvp?.notify ?? false;
  const [gTop, gBottom] = live ? LIVE_GRADIENT : eventGradient(event.id);

  const openMore = () => {
    const buttons: Array<{ text: string; style?: 'default' | 'destructive' | 'cancel'; onPress?: () => void }> = [
      { text: 'Compartir en un chat', onPress: () => onShare(event) },
    ];
    if (isOwner) buttons.push({ text: 'Eliminar evento', style: 'destructive', onPress: () => onDelete(event) });
    buttons.push({ text: 'Cancelar', style: 'cancel' });
    Alert.alert(event.title, undefined, buttons);
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ver detalles de ${event.title}`}
      onPress={() => onOpenDetail(event)}
      style={({ pressed }) => ({ borderRadius: 24, overflow: 'hidden', opacity: pressed ? 0.96 : 1 })}
    >
      <LinearGradient
        colors={[gTop, gBottom]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ padding: spacing(4), gap: spacing(3) }}
      >
        <CardBlobs />

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          {live ? <LiveBadge /> : <CalendarBadge date={starts} />}
          <View style={{ flexDirection: 'row', gap: spacing(2) }}>
            <CircleIconButton
              icon={isSaved ? 'bookmark' : 'bookmark-outline'}
              active={isSaved}
              activeColor={gBottom}
              accessibilityLabel={isSaved ? 'Quitar de guardados' : 'Guardar evento: te avisamos 1 hora antes'}
              onPress={() => onToggleRsvp(event.id, !isSaved)}
            />
            <CircleIconButton
              icon="ellipsis-horizontal"
              accessibilityLabel="Más opciones"
              onPress={openMore}
            />
          </View>
        </View>

        <View style={{ gap: spacing(1) }}>
          <Text
            numberOfLines={2}
            style={{ fontFamily: fonts.display, fontSize: 19, lineHeight: 23, color: '#fff' }}
          >
            {event.title}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="time-outline" size={12} color="rgba(255,255,255,0.85)" />
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12.5, color: '#fff' }}>
              {smartEventDate(starts)} · {format(starts, 'HH:mm')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons
              name={event.is_online ? 'globe-outline' : 'location-outline'}
              size={12}
              color="rgba(255,255,255,0.85)"
            />
            <Text
              numberOfLines={1}
              style={{ fontFamily: fonts.body, fontSize: 12.5, color: 'rgba(255,255,255,0.85)', flex: 1 }}
            >
              {event.is_online
                ? 'Online'
                : [event.province, event.location].filter(Boolean).join(' · ') || 'Presencial'}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {savedTotal > 0 ? (
            <SavedByStack savers={savers} total={savedTotal} />
          ) : (
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              backgroundColor: 'rgba(255,255,255,0.14)',
              borderRadius: 999,
              paddingHorizontal: spacing(3),
              paddingVertical: spacing(1.5),
            }}>
              <Ionicons name="bookmark-outline" size={12} color="#fff" />
              <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 12.5, color: '#fff' }}>Sé el primero en guardar</Text>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ver detalles del evento"
            onPress={() => onOpenDetail(event)}
            style={({ pressed }) => ({
              backgroundColor: '#fff',
              borderRadius: 999,
              paddingHorizontal: spacing(4.5),
              paddingVertical: spacing(2),
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Text style={{ fontFamily: fonts.bodyMedium, fontSize: 13, color: gBottom }}>
              Ver detalles
            </Text>
          </Pressable>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

export function EventsScreen({ onBack }: { onBack?: () => void }) {
  const t = useTheme();
  const router = useRouter();
  const userId = useSession((s) => s.session?.user.id);
  const profile = useSession((s) => s.profile);
  const province = profile?.province;
  const isFiltered = !!(province && province !== 'Argentina');

  const events = useAllEvents(province);
  const rsvpsQuery = useMyRsvps();
  const toggleRsvp = useToggleRsvp();
  const deleteEvent = useDeleteEvent();
  const [shareBody, setShareBody] = useState<string | null>(null);

  const allItems = useMemo(
    () => events.data?.pages.flatMap((p) => p.items) ?? [],
    [events.data]
  );

  // Ordenados por fecha (ya vienen así del server); acá solo separamos los
  // que ya arrancaron (van al slide "En curso") de los próximos.
  const inProgress = useMemo(
    () => allItems.filter((e) => new Date(e.starts_at).getTime() <= Date.now()),
    [allItems]
  );
  const upcoming = useMemo(
    () => allItems.filter((e) => new Date(e.starts_at).getTime() > Date.now()),
    [allItems]
  );

  const savers = useEventSavers(useMemo(() => allItems.map((e) => e.id), [allItems]));

  const rsvps = useMemo(
    () => (rsvpsQuery.data ?? []).map((r) => ({ event_id: r.event_id, notify: r.notify })),
    [rsvpsQuery.data]
  );

  // Tira de fechas: calendario contiguo desde hoy-2 hasta hoy+60. Al arrancar
  // sin scrollear ya se ven los 2 días pasados + hoy (queda ~centrado entre
  // los que siguen); deslizar a la derecha destapa los próximos días.
  const todayKey = useMemo(() => localDayKey(new Date()), []);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);

  const dateStripDates = useMemo(() => {
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 2);
    const days: Date[] = [];
    for (let i = 0; i < 2 + 1 + 60; i++) {
      days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    }
    return days;
  }, []);

  const filteredUpcoming = useMemo(
    () => upcoming.filter((e) => localDayKey(new Date(e.starts_at)) === selectedDateKey),
    [upcoming, selectedDateKey]
  );
  const viewingToday = selectedDateKey === todayKey;

  const confirmDelete = (event: Event) => {
    Alert.alert(
      'Eliminar evento',
      `¿Eliminar "${event.title}"? Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: () => deleteEvent.mutate(event.id) },
      ]
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.colors.background }}>
      <PageHeader
        title="Eventos"
        accentColor={tabAccentColors.events}
        rightActions={
          <>
            <HeaderActionButton
              icon="add"
              iconSize={18}
              variant="accent"
              label="Crear"
              accessibilityLabel="Crear evento"
              onPress={() => router.push('/events/new')}
            />
            <GlobalHeaderActions />
          </>
        }
      />
      {onBack ? <BackButton onPress={onBack} /> : null}

      {events.isError ? (
        <ErrorBanner
          message={`No pudimos cargar los eventos: ${events.error?.message ?? ''}`}
          onRetry={() => events.refetch()}
        />
      ) : null}

      <FlatList
        data={filteredUpcoming}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: spacing(4), paddingTop: spacing(4), gap: spacing(3), paddingBottom: spacing(10) }}
        ListHeaderComponent={
          <View style={{ gap: spacing(3), marginBottom: spacing(1) }}>
            <DateStrip dates={dateStripDates} selectedKey={selectedDateKey} onSelect={setSelectedDateKey} />
            <SearchScopeBanner province={isFiltered ? province : null} />
            {viewingToday && inProgress.length > 0 ? (
              <View style={{ gap: spacing(2) }}>
                <Text style={{
                  fontFamily: fonts.pixel,
                  fontSize: 9,
                  color: LIVE_GRADIENT[0],
                  textTransform: 'uppercase',
                  letterSpacing: 1,
                }}>
                  {`En curso ahora · ${inProgress.length}`}
                </Text>
                <FlatList
                  horizontal
                  data={inProgress}
                  keyExtractor={(item) => `live-${item.id}`}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: spacing(3) }}
                  renderItem={({ item }) => (
                    <View style={{ width: 280 }}>
                      <EventCard
                        event={item}
                        live
                        rsvps={rsvps}
                        onToggleRsvp={(eventId, notify) => toggleRsvp.mutate({ eventId, notify })}
                        rsvpLoading={toggleRsvp.isPending}
                        savers={savers.data?.get(item.id) ?? []}
                        savedTotal={(savers.data?.get(item.id) ?? []).length}
                        onOpenDetail={(ev) => router.push({ pathname: '/events/[id]', params: { id: ev.id } })}
                        onShare={(ev) => setShareBody(eventShareBody(ev))}
                        onDelete={confirmDelete}
                        isOwner={item.created_by === userId}
                      />
                    </View>
                  )}
                />
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          events.isLoading ? (
            <Centered>
              <CoinLoader size={90} />
              <Body muted>Cargando eventos…</Body>
            </Centered>
          ) : allItems.length === 0 ? (
            <Centered>
              <Ionicons name="calendar-outline" size={44} color={t.colors.textMuted} />
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: t.colors.text }}>
                Sin eventos próximos
              </Text>
              <Body muted style={{ textAlign: 'center' }}>
                {isFiltered
                  ? `No hay eventos en ${province} por ahora. ¡Sé el primero en crear uno con el + de arriba!`
                  : '¡Sé el primero en crear un evento para la comunidad! Tocá el + de arriba.'}
              </Body>
            </Centered>
          ) : (
            <Centered>
              <Ionicons name="calendar-outline" size={44} color={t.colors.textMuted} />
              <Text style={{ fontFamily: fonts.display, fontSize: 18, color: t.colors.text }}>
                {viewingToday ? 'Sin eventos hoy' : 'Sin eventos ese día'}
              </Text>
              <Body muted style={{ textAlign: 'center' }}>
                Elegí otra fecha arriba para ver más eventos.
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
              <ActivityIndicator color={softUI.accent} />
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <EventCard
            event={item}
            rsvps={rsvps}
            onToggleRsvp={(eventId, notify) => toggleRsvp.mutate({ eventId, notify })}
            rsvpLoading={toggleRsvp.isPending}
            savers={savers.data?.get(item.id) ?? []}
            savedTotal={(savers.data?.get(item.id) ?? []).length}
            onOpenDetail={(ev) => router.push({ pathname: '/events/[id]', params: { id: ev.id } })}
            onShare={(ev) => setShareBody(eventShareBody(ev))}
            onDelete={confirmDelete}
            isOwner={item.created_by === userId}
          />
        )}
      />

      <ShareToChatSheet
        visible={shareBody !== null}
        onClose={() => setShareBody(null)}
        body={shareBody ?? ''}
      />
    </View>
  );
}
