/**
 * Pantalla de Eventos (compartida): vive como tab principal
 * (app/(tabs)/events.tsx) y como ruta pusheada para deep links
 * (app/events/index.tsx, p.ej. desde notificaciones paapp://events).
 *
 * Arriba, un panel con el saludo, la semana (L–D, deslizable, con flechas y
 * "+" para crear) y los eventos del día elegido como bloques de color con la
 * hora. Al medio, la cantidad de próximos con "Buscar" y "Guardados". Abajo,
 * una hoja con todos los próximos: fecha a la izquierda, card a la derecha
 * (lugar y quiénes lo guardaron). Tocar el mes abre el calendario del mes.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewInstance,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import Animated, { FadeIn } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Skeleton } from '@/components/Effects';
import { ErrorBanner } from '@/components/ui';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { useMediaUrl } from '@/lib/media';
import { useSession } from '@/stores/session';
import { avatarGradient, fonts, palette, softUI, spacing } from '@/theme';
import {
  useAllEvents,
  useEventSavers,
  useEventsInRange,
  useMyRsvps,
  useSearchEvents,
  type EventSaver,
} from '@/features/events/hooks';
import type { Event } from '@/lib/types';
import { openEventFrom } from '@/lib/expandTransition';
import { TAB_BAR_SPACE } from '@/components/FloatingTabBar';

const DAY_MS = 86_400_000;
/** Duración que dibujamos para eventos sin ends_at. */
const DISPLAY_DURATION_MS = 3_600_000;

// ── Fechas ─────────────────────────────────────────────────────────

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}
function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function eventEnd(e: Event): Date {
  return e.ends_at ? new Date(e.ends_at) : new Date(new Date(e.starts_at).getTime() + DISPLAY_DURATION_MS);
}

/** "08:00" (24 h, como se usa acá). */
function hhmm(d: Date): string {
  return format(d, 'HH:mm');
}
/** "20:00–22:00" · "20:00" */
function timeRange(e: Event): string {
  const s = hhmm(new Date(e.starts_at));
  return e.ends_at ? `${s}–${hhmm(new Date(e.ends_at))}` : s;
}
/**
 * Cuenta regresiva hasta el inicio: "2d 4h 10m" / "4h 10m" / "10m".
 * 'live' mientras transcurre, 'past' cuando terminó. Se actualiza cada minuto.
 */
export function useEventCountdown(startsAt: string, endsAt: string | null): { state: 'upcoming' | 'live' | 'past'; label: string } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const start = new Date(startsAt).getTime();
  const end = endsAt ? new Date(endsAt).getTime() : start + DISPLAY_DURATION_MS;
  if (now >= end) return { state: 'past', label: 'Finalizado' };
  if (now >= start) return { state: 'live', label: 'En vivo' };
  const mins = Math.max(1, Math.ceil((start - now) / 60_000));
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  const label = d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m` : `${m}m`;
  return { state: 'upcoming', label };
}

/** Color estable por evento (texto oscuro encima). */
const EVENT_COLORS = [palette.eventoBloque, palette.feedAzul, palette.naranja, palette.celeste, palette.sol] as const;
function colorIndex(e: { id: string }): number {
  let h = 0;
  for (let i = 0; i < e.id.length; i++) h = (h * 31 + e.id.charCodeAt(i)) | 0;
  return Math.abs(h) % EVENT_COLORS.length;
}
export function eventColor(e: { id: string }): string {
  return EVENT_COLORS[colorIndex(e)]!;
}
/** Lunes de la semana de `d`. */
function startOfWeek(d: Date): Date {
  return addDays(startOfDay(d), -((d.getDay() + 6) % 7));
}
/** Eventos que tocan el día, ordenados por inicio. */
function eventsOnDay(list: Event[], day: Date): Event[] {
  const s = day.getTime();
  const e = s + DAY_MS;
  return list
    .filter((ev) => new Date(ev.starts_at).getTime() < e && eventEnd(ev).getTime() > s)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

function placeLabel(e: Event): string {
  if (e.is_online) return 'Remoto';
  return [e.location, e.province].filter(Boolean).join(', ');
}

function CircleButton({
  icon,
  label,
  onPress,
  children,
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  children?: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.circle, { opacity: pressed ? 0.7 : 1 }]}
    >
      {icon ? <Ionicons name={icon} size={22} color={softUI.textPrimary} /> : children}
    </Pressable>
  );
}

/** Calendario del mes para saltar a una fecha (puntos = días con eventos). */
function MonthPicker({
  selected,
  province,
  onSelect,
}: {
  selected: Date;
  province: string | null | undefined;
  onSelect: (d: Date) => void;
}) {
  const [month, setMonth] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));
  const nextMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const events = useEventsInRange(month, nextMonth, province);
  const today = new Date();

  const daysWithEvents = useMemo(() => {
    const set = new Set<number>();
    for (const e of events.data ?? []) {
      let d = startOfDay(new Date(e.starts_at));
      const end = eventEnd(e);
      while (d < end && d < nextMonth) {
        if (d >= month) set.add(d.getDate());
        d = addDays(d, 1);
      }
    }
    return set;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events.data, month.getTime()]);

  // Semana arrancando en lunes.
  const offset = (month.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <Animated.View entering={FadeIn.duration(150)} style={styles.picker}>
      <View style={styles.pickerHeader}>
        <Pressable
          accessibilityLabel="Mes anterior"
          hitSlop={10}
          onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
        >
          <Ionicons name="chevron-back" size={20} color={softUI.textPrimary} />
        </Pressable>
        <Text style={styles.pickerTitle}>{capitalize(format(month, "LLLL yyyy", { locale: es }))}</Text>
        <Pressable
          accessibilityLabel="Mes siguiente"
          hitSlop={10}
          onPress={() => setMonth(nextMonth)}
        >
          <Ionicons name="chevron-forward" size={20} color={softUI.textPrimary} />
        </Pressable>
      </View>
      <View style={styles.pickerGrid}>
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
          <Text key={`h${i}`} style={styles.pickerWeekday}>{d}</Text>
        ))}
        {cells.map((n, i) => {
          if (n === null) return <View key={`e${i}`} style={styles.pickerCell} />;
          const date = new Date(month.getFullYear(), month.getMonth(), n);
          const isSel = sameDay(date, selected);
          const isToday = sameDay(date, today);
          return (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={format(date, "EEEE d 'de' MMMM", { locale: es })}
              onPress={() => onSelect(date)}
              style={styles.pickerCell}
            >
              <View style={[styles.pickerDay, isSel && { backgroundColor: softUI.accent }]}>
                <Text
                  style={[
                    styles.pickerDayText,
                    isToday && !isSel && { fontFamily: fonts.bodyBold },
                    isSel && { color: softUI.bgMain, fontFamily: fonts.bodyBold },
                  ]}
                >
                  {n}
                </Text>
              </View>
              <View
                style={[
                  styles.pickerDot,
                  { backgroundColor: daysWithEvents.has(n) ? palette.eventoBloque : 'transparent' },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}

// ── Búsqueda ───────────────────────────────────────────────────────

function SearchResultCard({ event, onPress }: { event: Event; onPress: () => void }) {
  const cover = useMediaUrl(event.cover_key);
  const place = placeLabel(event);
  if (event.cover_key) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${event.title}, ${timeRange(event)}`}
        onPress={onPress}
        style={({ pressed }) => [styles.coverCard, { opacity: pressed ? 0.85 : 1 }]}
      >
        {cover.url ? (
          <Image source={{ uri: cover.url }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
        ) : null}
        <LinearGradient
          colors={['transparent', `${softUI.bgMain}CC`]}
          locations={[0.3, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={{ padding: spacing(4), gap: 2 }}>
          <Text style={styles.coverTitle} numberOfLines={1}>{event.title}</Text>
          <Text style={styles.coverMeta} numberOfLines={1}>{timeRange(event)}</Text>
          {place ? <Text style={styles.coverMeta} numberOfLines={1}>{place}</Text> : null}
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${timeRange(event)}`}
      onPress={onPress}
      style={({ pressed }) => [styles.resultCard, { opacity: pressed ? 0.85 : 1 }]}
    >
      <Text style={styles.resultTitle} numberOfLines={1}>{event.title}</Text>
      <Text style={styles.resultMeta} numberOfLines={1}>
        {timeRange(event)}
        {place ? ` en ${place}` : ''}
      </Text>
    </Pressable>
  );
}

function SearchView({
  province,
  onClose,
  onOpen,
}: {
  province: string | null | undefined;
  onClose: () => void;
  onOpen: (e: Event) => void;
}) {
  const insets = useSafeAreaInsets();
  const [term, setTerm] = useState('');
  const results = useSearchEvents(term, province);
  const ready = term.trim().length >= 2;
  const data = ready ? results.data ?? [] : [];

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <View style={[styles.searchBar, { paddingTop: insets.top + spacing(2) }]}>
        <CircleButton icon="chevron-back" label="Cerrar búsqueda" onPress={onClose} />
        <TextInput
          value={term}
          onChangeText={setTerm}
          autoFocus
          placeholder="Buscar eventos"
          placeholderTextColor={softUI.textSecondary}
          selectionColor={softUI.textPrimary}
          returnKeyType="search"
          style={styles.searchInput}
        />
        {term ? (
          <Pressable accessibilityLabel="Borrar búsqueda" hitSlop={8} onPress={() => setTerm('')} style={styles.clearBtn}>
            <Ionicons name="close" size={16} color={softUI.bgMain} />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={data}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: spacing(4), paddingBottom: TAB_BAR_SPACE + spacing(10), gap: spacing(5) }}
        renderItem={({ item, index }) => {
          const d = new Date(item.starts_at);
          const prev = index > 0 ? data[index - 1] : undefined;
          const showDate = !prev || !sameDay(new Date(prev.starts_at), d);
          return (
            <View style={{ flexDirection: 'row', gap: spacing(3) }}>
              <View style={styles.resultDate}>
                {showDate ? (
                  <>
                    <Text style={styles.resultMonth}>{capitalize(format(d, 'MMM', { locale: es }))}.</Text>
                    <Text style={[styles.resultDay, sameDay(d, new Date()) && { fontFamily: fonts.bodyBold }]}>
                      {d.getDate()}
                    </Text>
                  </>
                ) : null}
              </View>
              <View style={{ flex: 1 }}>
                <SearchResultCard event={item} onPress={() => onOpen(item)} />
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={{ alignItems: 'center', paddingTop: spacing(16), gap: spacing(2) }}>
            {ready && results.isFetching ? (
              <ActivityIndicator color={softUI.textPrimary} />
            ) : (
              <>
                <Ionicons name="search" size={32} color={softUI.textSecondary} />
                <Text style={styles.emptyText}>
                  {ready ? 'No encontramos eventos con esa búsqueda.' : 'Buscá por nombre, lugar o descripción.'}
                </Text>
              </>
            )}
          </View>
        }
      />
    </View>
  );
}

// ── Pantalla ───────────────────────────────────────────────────────

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'] as const;

/** Color sólido de la card según si lo guardaste (texto oscuro encima). */
const SAVED_BG = palette.avatarVioleta;
const UNSAVED_BG = palette.avatarCeleste;
const INK = softUI.bgMain;
const INK_SOFT = `${softUI.bgMain}B3`;

/** Etiqueta "Guardado" (solo en los que guardaste). */
function SavedTag({ saved }: { saved: boolean }) {
  if (!saved) return null;
  return (
    <View style={styles.savedTag} accessibilityLabel="Guardado">
      <Ionicons name="bookmark" size={13} color={INK} />
      <Text style={styles.savedTagText}>Guardado</Text>
    </View>
  );
}

/** "Remoto" / lugar, con su ícono. */
function PlaceMeta({ event, color, size = 13 }: { event: Event; color: string; size?: number }) {
  const place = placeLabel(event);
  if (!place) return null;
  return (
    <View style={styles.metaItem}>
      <Ionicons name={event.is_online ? 'videocam-outline' : 'location-outline'} size={size + 1} color={color} />
      <Text style={[styles.metaText, { color, fontSize: size }]} numberOfLines={1}>
        {place}
      </Text>
    </View>
  );
}

/** Evento del día elegido (panel de arriba): bloque de color con hora a la izquierda. */
function DayEventCard({ event, saved, onPress }: { event: Event; saved: boolean; onPress: () => void }) {
  const ref = useRef<ViewInstance>(null);
  const ink = INK;
  const soft = INK_SOFT;
  const color = saved ? SAVED_BG : UNSAVED_BG;
  return (
    <View style={styles.dayRow}>
      <Text style={styles.dayTime}>{hhmm(new Date(event.starts_at))}</Text>
      <Pressable
        accessibilityRole="button"
        ref={ref}
        accessibilityLabel={`${event.title}, ${timeRange(event)}`}
        onPress={() => openEventFrom(ref.current, color, onPress)}
        style={({ pressed }) => [styles.dayCard, { backgroundColor: color, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
      >
        <View style={styles.titleRow}>
          <Text style={[styles.dayCardTitle, { color: ink }]} numberOfLines={1}>
            {event.title}
          </Text>
          <SavedTag saved={saved} />
          <Ionicons name="chevron-forward" size={18} color={ink} />
        </View>
        <View style={styles.metaRow}>
          <PlaceMeta event={event} color={soft} />
          <Text style={[styles.metaText, { color: soft }]}>•</Text>
          <View style={styles.metaItem}>
            <Ionicons name="time-outline" size={14} color={soft} />
            <Text style={[styles.metaText, { color: soft }]}>{timeRange(event)}</Text>
          </View>
        </View>
      </Pressable>
    </View>
  );
}

/** Fila de la lista de próximos: fecha a la izquierda, card a la derecha. */
function UpcomingRow({
  event,
  saved,
  savers,
  now,
  onPress,
}: {
  event: Event;
  saved: boolean;
  savers: EventSaver[];
  now: Date;
  onPress: () => void;
}) {
  const ref = useRef<ViewInstance>(null);
  const d = new Date(event.starts_at);
  const live = d <= now && eventEnd(event) > now;
  const first = savers[0];
  return (
    <View style={styles.upRow}>
      <View style={styles.upDate}>
        {sameDay(d, now) ? (
          // Eventos de hoy: "HOY" en vez de "13 dic".
          <Text style={styles.upToday}>HOY</Text>
        ) : (
          <>
            <Text style={styles.upDay}>{d.getDate()}</Text>
            <Text style={styles.upMonth}>{capitalize(format(d, 'MMM', { locale: es })).replace('.', '')}</Text>
          </>
        )}
        <Text style={[styles.upHour, live && { color: palette.verde, fontFamily: fonts.bodyBold }]}>
          {live ? 'Ahora' : hhmm(d)}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${event.title}, ${format(d, "EEEE d 'de' MMMM", { locale: es })}, ${timeRange(event)}`}
        ref={ref}
        onPress={() => openEventFrom(ref.current, saved ? SAVED_BG : UNSAVED_BG, onPress)}
        style={({ pressed }) => [
          styles.upCard,
          { backgroundColor: saved ? SAVED_BG : UNSAVED_BG, transform: [{ scale: pressed ? 0.98 : 1 }] },
        ]}
      >
        <View style={styles.titleRow}>
          <Text style={styles.upTitle} numberOfLines={1}>
            {event.title}
          </Text>
          <SavedTag saved={saved} />
          <Ionicons name="chevron-forward" size={17} color={INK} />
        </View>
        <View style={[styles.metaRow, { marginTop: spacing(3) }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <PlaceMeta event={event} color={INK_SOFT} />
          </View>
          {first ? (
            <View style={styles.saver}>
              <KeyAvatar name={first.display_name} avatarKey={first.avatar_key} size={22} />
              <Text style={[styles.metaText, { color: INK_SOFT }]} numberOfLines={1}>
                {first.display_name.split(' ')[0]}
                {savers.length > 1 ? ` y ${savers.length - 1} más` : ''}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

function UpcomingSkeleton() {
  return (
    <View style={{ gap: spacing(3), paddingTop: spacing(1) }}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={styles.upRow}>
          <View style={[styles.upDate, { gap: 6 }]}>
            <Skeleton style={{ width: 18, height: 12, borderRadius: 6 }} />
            <Skeleton style={{ width: 28, height: 14, borderRadius: 7 }} />
            <Skeleton style={{ width: 34, height: 11, borderRadius: 6 }} />
          </View>
          <Skeleton style={{ flex: 1, height: 84, borderRadius: 18 }} />
        </View>
      ))}
    </View>
  );
}

export function EventsScreen({ onBack }: { onBack?: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useSession((s) => s.profile);
  const province = profile?.province;

  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [dayExpanded, setDayExpanded] = useState(false);

  // Reloj para "Ahora" / en vivo.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const weekStart = startOfWeek(day);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps
  const week = useEventsInRange(weekStart, addDays(weekStart, 7), province);
  const dayEvents = useMemo(() => eventsOnDay(week.data ?? [], day), [week.data, day]);
  const busyDays = useMemo(() => {
    const set = new Set<number>();
    for (const d of weekDays) if (eventsOnDay(week.data ?? [], d).length) set.add(d.getTime());
    return set;
  }, [week.data, weekDays]);

  // Próximos (no terminados), paginados.
  const upcoming = useAllEvents(province);
  const rsvps = useMyRsvps();
  // Igual que el detalle: guardado = con aviso activado.
  const savedIds = useMemo(() => new Set((rsvps.data ?? []).filter((r) => r.notify).map((r) => r.event_id)), [rsvps.data]);
  const allUpcoming = useMemo(() => (upcoming.data?.pages ?? []).flatMap((p) => p.items), [upcoming.data]);
  const list = savedOnly ? allUpcoming.filter((e) => savedIds.has(e.id)) : allUpcoming;
  const savers = useEventSavers(list.slice(0, 40).map((e) => e.id));

  const openEvent = (e: Event) => router.push({ pathname: '/events/[id]', params: { id: e.id } });
  const goWeek = (dir: number) => {
    setDay((d) => addDays(d, 7 * dir));
    setDayExpanded(false);
  };
  const isThisWeek = sameDay(weekStart, startOfWeek(now));

  // Deslizar la semana = semana anterior / siguiente.
  const swipe = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .maxPointers(1)
        .activeOffsetX([-25, 25])
        .failOffsetY([-15, 15])
        .onEnd((e) => {
          if (Math.abs(e.translationX) < 50) return;
          goWeek(e.translationX < 0 ? 1 : -1);
        }),
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (searching) {
    return <SearchView province={province} onClose={() => setSearching(false)} onOpen={openEvent} />;
  }

  const firstName = (profile?.display_name ?? '').split(' ')[0] || 'hola';
  const shownDay = dayExpanded ? dayEvents : dayEvents.slice(0, 2);
  const count = list.length;
  const countLabel = `${count}${!savedOnly && upcoming.hasNextPage ? '+' : ''} ${savedOnly ? (count === 1 ? 'guardado' : 'guardados') : count === 1 ? 'próximo' : 'próximos'}`;

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      {/* Panel superior: saludo, semana y eventos del día */}
      <View style={[styles.top, { paddingTop: insets.top + spacing(2) }]}>
        <View style={styles.greetRow}>
          {onBack ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={onBack} hitSlop={8} style={styles.navBtn}>
              <Ionicons name="chevron-back" size={22} color={softUI.textPrimary} />
            </Pressable>
          ) : null}
          <KeyAvatar name={profile?.display_name ?? '?'} avatarKey={profile?.avatar_key} size={36} />
          <Text style={styles.greet} numberOfLines={1}>
            <Text style={{ color: softUI.textSecondary }}>Hola </Text>
            {firstName}
          </Text>
          {!isThisWeek ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ir a hoy"
              onPress={() => {
                setDay(startOfDay(new Date()));
                setDayExpanded(false);
              }}
              hitSlop={6}
              style={styles.todayBtn}
            >
              <Text style={styles.todayText}>Hoy</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Crear evento"
            onPress={() => router.push('/events/new')}
            hitSlop={4}
            style={{ marginLeft: spacing(1) }}
          >
            <LinearGradient colors={avatarGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.plusRing}>
              <View style={styles.plusInner}>
                <Ionicons name="add" size={22} color={softUI.textPrimary} />
              </View>
            </LinearGradient>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Semana anterior" onPress={() => goWeek(-1)} hitSlop={8} style={styles.navBtn}>
            <Ionicons name="chevron-back" size={20} color={softUI.textPrimary} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Semana siguiente" onPress={() => goWeek(1)} hitSlop={8} style={styles.navBtn}>
            <Ionicons name="chevron-forward" size={20} color={softUI.textPrimary} />
          </Pressable>
        </View>

        <GestureDetector gesture={swipe}>
          <View style={styles.weekRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${format(day, 'MMMM yyyy', { locale: es })}, ${pickerOpen ? 'cerrar' : 'abrir'} calendario`}
              onPress={() => setPickerOpen((v) => !v)}
              style={styles.monthCol}
            >
              <Text style={styles.yearText}>{day.getFullYear()}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                <Text style={styles.monthText}>{capitalize(format(day, 'MMM', { locale: es })).replace('.', '')}</Text>
                <Ionicons name={pickerOpen ? 'caret-up' : 'caret-down'} size={10} color={softUI.textSecondary} />
              </View>
            </Pressable>
            <View style={styles.weekDivider} />
            {weekDays.map((d, i) => {
              const sel = sameDay(d, day);
              const today = sameDay(d, now);
              return (
                <Pressable
                  key={d.getTime()}
                  accessibilityRole="button"
                  accessibilityState={{ selected: sel }}
                  accessibilityLabel={format(d, "EEEE d 'de' MMMM", { locale: es })}
                  onPress={() => {
                    setDay(d);
                    setDayExpanded(false);
                  }}
                  style={styles.dayCol}
                >
                  <Text style={[styles.weekLetter, (sel || today) && { color: softUI.textPrimary, fontFamily: fonts.bodyBold }]}>
                    {WEEKDAYS[i]}
                  </Text>
                  <View style={[styles.dayNum, sel && styles.dayNumOn]}>
                    <Text style={[styles.dayNumText, today && { color: softUI.textPrimary, fontFamily: fonts.bodyBold }, sel && styles.dayNumTextOn]}>
                      {d.getDate()}
                    </Text>
                  </View>
                  <View style={[styles.busyDot, { backgroundColor: busyDays.has(d.getTime()) && !sel ? palette.eventoBloque : 'transparent' }]} />
                </Pressable>
              );
            })}
          </View>
        </GestureDetector>

        {pickerOpen ? (
          <MonthPicker
            selected={day}
            province={province}
            onSelect={(d) => {
              setDay(startOfDay(d));
              setPickerOpen(false);
              setDayExpanded(false);
            }}
          />
        ) : (
          <View style={styles.daySection}>
            {week.isLoading ? (
              <View style={styles.dayRow}>
                <Skeleton style={{ width: 40, height: 12, borderRadius: 6, marginTop: 4 }} />
                <Skeleton style={[styles.dayCard, { height: 70 }]} />
              </View>
            ) : dayEvents.length ? (
              <>
                {shownDay.map((e) => (
                  <DayEventCard key={e.id} event={e} saved={savedIds.has(e.id)} onPress={() => openEvent(e)} />
                ))}
                {dayEvents.length > 2 ? (
                  <Pressable accessibilityRole="button" onPress={() => setDayExpanded((v) => !v)} hitSlop={6} style={styles.moreBtn}>
                    <Text style={styles.moreText}>{dayExpanded ? 'Ver menos' : `+${dayEvents.length - 2} más este día`}</Text>
                  </Pressable>
                ) : null}
              </>
            ) : (
              <View style={styles.dayRow}>
                <Text style={styles.dayTime}> </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Crear evento este día"
                  onPress={() => router.push('/events/new')}
                  style={styles.dayEmpty}
                >
                  <Text style={styles.dayEmptyText}>
                    {sameDay(day, now) ? 'Hoy no hay eventos' : `Sin eventos el ${format(day, "EEEE d", { locale: es })}`}
                  </Text>
                  <View style={styles.dayEmptyBtn}>
                    <Ionicons name="add" size={16} color={softUI.bgMain} />
                    <Text style={styles.dayEmptyLink}>Crear</Text>
                  </View>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </View>

      {/* Barra: cantidad + buscar + guardados */}
      <View style={styles.bar}>
        <Text style={styles.barCount} numberOfLines={1}>
          {upcoming.isLoading ? 'Cargando…' : countLabel.toUpperCase()}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Buscar eventos" onPress={() => setSearching(true)} style={styles.barPill}>
          <Ionicons name="search" size={17} color={softUI.textPrimary} />
          <Text style={styles.barPillText}>Buscar</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: savedOnly }}
          accessibilityLabel="Solo guardados"
          onPress={() => setSavedOnly((v) => !v)}
          style={[styles.barPill, savedOnly && { backgroundColor: softUI.accent }]}
        >
          <Ionicons name={savedOnly ? 'bookmark' : 'bookmark-outline'} size={16} color={savedOnly ? softUI.bgMain : softUI.textPrimary} />
          <Text style={[styles.barPillText, savedOnly && { color: softUI.bgMain }]}>Guardados</Text>
        </Pressable>
      </View>

      {upcoming.isError ? (
        <ErrorBanner message={`No pudimos cargar los eventos: ${upcoming.error?.message ?? ''}`} onRetry={() => void upcoming.refetch()} />
      ) : null}

      {/* Hoja con los próximos eventos */}
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <FlatList
          data={list}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{ paddingTop: spacing(2), paddingBottom: (onBack ? insets.bottom : TAB_BAR_SPACE) + spacing(6), gap: spacing(3) }}
          showsVerticalScrollIndicator={false}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (upcoming.hasNextPage && !upcoming.isFetchingNextPage) void upcoming.fetchNextPage();
          }}
          renderItem={({ item }) => (
            <UpcomingRow
              event={item}
              saved={savedIds.has(item.id)}
              savers={savers.data?.get(item.id) ?? []}
              now={now}
              onPress={() => openEvent(item)}
            />
          )}
          ListEmptyComponent={
            upcoming.isLoading ? (
              <UpcomingSkeleton />
            ) : (
              <View style={styles.sheetEmpty}>
                <Ionicons name={savedOnly ? 'bookmark-outline' : 'calendar-outline'} size={30} color={softUI.textSecondary} />
                <Text style={styles.emptyText}>
                  {savedOnly ? 'Todavía no guardaste eventos. Guardalos desde su detalle y te avisamos antes.' : 'No hay eventos próximos. ¡Organizá el primero!'}
                </Text>
                {!savedOnly ? (
                  <Pressable accessibilityRole="button" onPress={() => router.push('/events/new')} style={styles.emptyCta}>
                    <Text style={styles.emptyCtaText}>Crear evento</Text>
                  </Pressable>
                ) : null}
              </View>
            )
          }
          ListFooterComponent={
            upcoming.isFetchingNextPage ? <ActivityIndicator color={softUI.textSecondary} style={{ marginVertical: spacing(4) }} /> : undefined
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  picker: {
    backgroundColor: softUI.bgCard,
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(3),
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing(2),
  },
  pickerTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  pickerWeekday: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
    paddingVertical: spacing(1),
  },
  pickerCell: {
    width: `${100 / 7}%`,
    alignItems: 'center',
    paddingVertical: 2,
  },
  pickerDay: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerDayText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  pickerDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 1,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(3),
    backgroundColor: softUI.bgCard,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 22,
    color: softUI.textPrimary,
    paddingVertical: spacing(2),
  },
  clearBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: softUI.textSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultDate: {
    width: 44,
    alignItems: 'center',
    paddingTop: spacing(1),
  },
  resultMonth: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
  },
  resultDay: {
    fontFamily: fonts.body,
    fontSize: 26,
    color: softUI.textPrimary,
  },
  resultCard: {
    backgroundColor: palette.eventoBloque,
    borderRadius: 8,
    paddingHorizontal: spacing(3.5),
    paddingVertical: spacing(3),
    gap: 2,
  },
  resultTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 17,
    color: softUI.bgMain,
  },
  resultMeta: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.bgMain,
    opacity: 0.85,
  },
  coverCard: {
    height: 190,
    borderRadius: 8,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    backgroundColor: softUI.bgCard,
  },
  coverTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 18,
    color: softUI.textPrimary,
  },
  coverMeta: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    color: softUI.textPrimary,
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textSecondary,
    textAlign: 'center',
  },
  // ── Panel superior ──
  top: {
    backgroundColor: softUI.bgCard,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(4),
  },
  greetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  greet: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 21,
    letterSpacing: -0.4,
    color: softUI.textPrimary,
    marginLeft: spacing(1),
  },
  todayBtn: {
    height: 30,
    paddingHorizontal: spacing(3),
    borderRadius: 15,
    backgroundColor: softUI.bgCardHover,
    justifyContent: 'center',
  },
  todayText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textPrimary,
  },
  plusRing: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusInner: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtn: {
    width: 30,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing(5),
  },
  monthCol: {
    width: 56,
  },
  yearText: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
  },
  monthText: {
    fontFamily: fonts.bodyBold,
    fontSize: 22,
    letterSpacing: -0.4,
    color: softUI.textPrimary,
  },
  weekDivider: {
    width: StyleSheet.hairlineWidth,
    height: 36,
    backgroundColor: softUI.borderSoft,
    marginRight: spacing(1),
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  weekLetter: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  dayNum: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumOn: {
    backgroundColor: softUI.accent,
  },
  dayNumText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 16,
    color: softUI.textSecondary,
  },
  dayNumTextOn: {
    fontFamily: fonts.bodyBold,
    color: softUI.bgMain,
  },
  busyDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  daySection: {
    marginTop: spacing(3),
    paddingTop: spacing(3),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: softUI.borderSoft,
    gap: spacing(2.5),
  },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(2),
  },
  dayTime: {
    width: 48,
    fontFamily: fonts.bodyBold,
    fontSize: 13.5,
    color: softUI.textSecondary,
    paddingTop: spacing(1),
  },
  dayCard: {
    flex: 1,
    borderRadius: 18,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3.5),
  },
  dayCardTitle: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 16,
  },
  dayEmpty: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 18,
    paddingHorizontal: spacing(4),
    height: 52,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    borderStyle: 'dashed',
  },
  dayEmptyText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  dayEmptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingLeft: spacing(2.5),
    paddingRight: spacing(3.5),
    borderRadius: 16,
    backgroundColor: softUI.accent,
  },
  dayEmptyLink: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.bgMain,
  },
  moreBtn: {
    marginLeft: 48 + spacing(2),
  },
  moreText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textSecondary,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    marginTop: spacing(1.5),
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  metaText: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
    flexShrink: 1,
  },
  // ── Barra del medio ──
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    paddingHorizontal: spacing(5),
    paddingVertical: spacing(3),
  },
  barCount: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    letterSpacing: 1.2,
    color: softUI.textPrimary,
  },
  barPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    height: 42,
    paddingHorizontal: spacing(4),
    borderRadius: 21,
    backgroundColor: softUI.bgCardHover,
  },
  barPillText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  // ── Hoja de próximos ──
  sheet: {
    flex: 1,
    backgroundColor: softUI.bgCard,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing(4),
    overflow: 'hidden',
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: softUI.borderSoft,
    marginTop: spacing(2.5),
    marginBottom: spacing(2),
  },
  upRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  upDate: {
    width: 46,
    alignItems: 'center',
  },
  upDay: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textSecondary,
  },
  upToday: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    letterSpacing: 0.5,
    color: softUI.textPrimary,
    marginVertical: 2,
  },
  upMonth: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: softUI.textSecondary,
    marginVertical: 2,
  },
  upHour: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  upCard: {
    flex: 1,
    borderRadius: 18,
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3.5),
    backgroundColor: UNSAVED_BG,
  },
  upTitle: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 15.5,
    color: INK,
  },
  savedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 24,
    paddingHorizontal: spacing(2),
    borderRadius: 11,
    backgroundColor: `${softUI.bgMain}1F`,
  },
  savedTagText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    color: INK,
  },
  saver: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    maxWidth: '50%',
  },
  sheetEmpty: {
    alignItems: 'center',
    gap: spacing(3),
    paddingTop: spacing(10),
    paddingHorizontal: spacing(6),
  },
  emptyCta: {
    height: 44,
    paddingHorizontal: spacing(6),
    borderRadius: 22,
    backgroundColor: softUI.accent,
    justifyContent: 'center',
  },
  emptyCtaText: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: softUI.bgMain,
  },
});
