/**
 * Pantalla de Eventos (compartida): vive como tab principal
 * (app/(tabs)/events.tsx) y como ruta pusheada para deep links
 * (app/events/index.tsx, p.ej. desde notificaciones paapp://events).
 *
 * Tres vistas (Día / Semana / Mes). Día y Semana: cards grandes con
 * portada, una abajo de la otra, con cuenta regresiva. Mes: estilo Google Calendar (chips de
 * meses, grilla con los eventos como etiquetas de color, hoy en círculo).
 * Swipe horizontal = mes anterior / siguiente (solo en Mes); botón "hoy"; FAB para crear.
 * La lupa abre la búsqueda: resultados como agenda (fecha a la izquierda,
 * card a la derecha; con portada si el evento tiene). Guardar, compartir y
 * eliminar viven en el detalle (/events/[id]).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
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

import { ErrorBanner } from '@/components/ui';
import { useMediaUrl } from '@/lib/media';
import { useSession } from '@/stores/session';
import { avatarGradient, fonts, palette, softUI, spacing, useTheme } from '@/theme';
import { useEventsInRange, useMyRsvps, useSearchEvents } from '@/features/events/hooks';
import type { Event } from '@/lib/types';
import { TAB_BAR_SPACE } from '@/components/FloatingTabBar';

const DAY_MS = 86_400_000;
/** Ancho de la columna de etiquetas (estilos de la cabecera del día). */
const LABEL_W = 68;

type CalMode = 'day' | 'week' | 'month';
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

/** "1 a. m.", "12 p. m." */
function hourLabel(h: number): string {
  // Espacios no separables: que "12 p. m." nunca se parta en dos líneas.
  return `${h % 12 || 12}\u00a0${h < 12 ? 'a.\u00a0m.' : 'p.\u00a0m.'}`;
}
/** "2:15" / "8" + período. */
function clock(d: Date): { text: string; period: string } {
  const h = d.getHours();
  const m = d.getMinutes();
  return {
    text: `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}`,
    period: h < 12 ? 'a. m.' : 'p. m.',
  };
}
/** "8–9 p. m." · "11 a. m.–1 p. m." · "8 p. m." */
function timeRange(e: Event): string {
  const s = clock(new Date(e.starts_at));
  if (!e.ends_at) return `${s.text} ${s.period}`;
  const end = clock(new Date(e.ends_at));
  return s.period === end.period
    ? `${s.text}–${end.text} ${end.period}`
    : `${s.text} ${s.period}–${end.text} ${end.period}`;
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
/**
 * Colores para los eventos de un mismo día: cada uno arranca en su color de
 * siempre y, si ya lo usa otro, toma el siguiente libre. Distintos entre sí
 * hasta agotar la paleta (máx. EVENT_COLORS.length); recién ahí se repiten.
 */
function distinctColors(list: { id: string }[]): string[] {
  const used = new Set<number>();
  return list.map((e) => {
    let idx = colorIndex(e);
    if (used.size < EVENT_COLORS.length) {
      while (used.has(idx)) idx = (idx + 1) % EVENT_COLORS.length;
    }
    used.add(idx);
    return EVENT_COLORS[idx]!;
  });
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

/** Ícono "hoy": calendario con el número del día adentro. */
function TodayIcon() {
  return (
    <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="calendar-clear-outline" size={24} color={softUI.textPrimary} />
      <Text style={styles.todayNumber}>{new Date().getDate()}</Text>
    </View>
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

/** Bloque de evento dentro de la grilla. */
function ModeSwitch({ mode, onChange }: { mode: CalMode; onChange: (m: CalMode) => void }) {
  const opts: { key: CalMode; label: string }[] = [
    { key: 'day', label: 'Día' },
    { key: 'week', label: 'Semana' },
    { key: 'month', label: 'Mes' },
  ];
  return (
    <View style={styles.modeRow}>
      {opts.map((o) => {
        const sel = o.key === mode;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: sel }}
            onPress={() => onChange(o.key)}
            style={[styles.modeBtn, sel && styles.modeBtnOn]}
          >
            <Text style={[styles.modeText, sel && styles.modeTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Vista semana: cabecera con los 7 días y grilla horaria de 7 columnas. */
// ── Agenda (Día / Semana) ──────────────────────────────────────────
// Cards grandes con portada a todo el ancho, una abajo de la otra, con la
// cuenta regresiva hasta que empieza cada evento.

/** Referencia para el alto de las cards (antes había un riel de 58 px). */
const RAIL_W = 58;
/** Portada por defecto de los eventos sin foto (la ilustración del login). */
const DEFAULT_EVENT_COVER = require('../../../../assets/login-bg.jpg');
const CARD_GAP = spacing(3);

function AgendaCard({
  event,
  width,
  height,
  saved,
  showDate,
  onPress,
}: {
  event: Event;
  width: number;
  height: number;
  saved: boolean;
  showDate: boolean;
  onPress: () => void;
}) {
  const cover = useMediaUrl(event.cover_key);
  const [loaded, setLoaded] = useState(false);
  const starts = new Date(event.starts_at);
  const place = event.is_online ? 'Online' : placeLabel(event) || 'Presencial';
  const countdown = useEventCountdown(event.starts_at, event.ends_at);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${format(starts, "EEEE d 'de' MMMM", { locale: es })}, ${timeRange(event)}`}
      onPress={onPress}
      style={({ pressed }) => [styles.agendaCard, { width, height, opacity: pressed ? 0.9 : 1 }]}
    >
      {event.cover_key ? (
        <>
          {!loaded ? <View style={[StyleSheet.absoluteFill, { backgroundColor: softUI.bgCardHover }]} /> : null}
          {cover.url ? (
            <Image
              source={{ uri: cover.url }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={150}
              onLoad={() => setLoaded(true)}
            />
          ) : null}
        </>
      ) : (
        <Image source={DEFAULT_EVENT_COVER} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
      )}
      <LinearGradient
        colors={[`${softUI.bgMain}00`, `${softUI.bgMain}E6`]}
        style={[styles.agendaShade, { height: height * 0.55 }]}
        pointerEvents="none"
      />

      <View style={styles.agendaTop}>
        <View
          style={[styles.agendaChip, { flexDirection: 'row', gap: 5 }, countdown.state === 'live' && { backgroundColor: palette.rojo }]}
          accessibilityLabel={countdown.state === 'upcoming' ? `Empieza en ${countdown.label}` : countdown.label}
        >
          <Ionicons name={countdown.state === 'live' ? 'radio-outline' : 'time-outline'} size={13} color={softUI.textPrimary} />
          <Text style={styles.agendaChipText}>{countdown.label}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: spacing(1.5) }}>
          {saved ? (
            <View style={[styles.agendaChip, { paddingHorizontal: 0, width: 30 }]}>
              <Ionicons name="bookmark" size={14} color={softUI.textPrimary} />
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.agendaBottom}>
        <Text style={styles.agendaTitle} numberOfLines={2}>{event.title}</Text>
        <View style={styles.agendaMetaRow}>
          <Text style={styles.agendaMeta} numberOfLines={1}>{place}</Text>
          <Text style={styles.agendaMetaRight} numberOfLines={1}>
            {showDate ? `${format(starts, "d 'de' MMM", { locale: es }).replace('.', '')}, ` : ''}
            {format(starts, 'HH:mm')} hs
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function AgendaView({
  mode,
  day,
  weekStart,
  events,
  savedIds,
  loading,
  onOpen,
  onCreate,
}: {
  mode: 'day' | 'week';
  day: Date;
  weekStart: Date;
  events: Event[];
  savedIds: Set<string>;
  loading: boolean;
  onOpen: (e: Event) => void;
  onCreate: () => void;
}) {
  const { width: screenW } = useWindowDimensions();
  const cardW = screenW - spacing(4) * 2;
  // 3/4 del alto original de la card.
  const cardH = Math.round((screenW - RAIL_W - spacing(7)) * 1.12 * 0.75);

  const items = useMemo(() => {
    if (mode === 'day') return eventsOnDay(events, day);
    const from = weekStart.getTime();
    const to = from + 7 * DAY_MS;
    return events
      .filter((e) => new Date(e.starts_at).getTime() < to && eventEnd(e).getTime() > from)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  }, [mode, weekStart, day, events]);

  const anchorKey = `${mode}-${mode === 'week' ? weekStart.getTime() : day.getTime()}`;

  return (
    <FlatList
      key={anchorKey}
      data={items}
      keyExtractor={(e) => e.id}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: spacing(4), paddingTop: spacing(4), paddingBottom: TAB_BAR_SPACE + spacing(24) }}
      showsVerticalScrollIndicator={false}
      renderItem={({ item }) => (
        <Animated.View entering={FadeIn.duration(160)} style={{ marginBottom: CARD_GAP }}>
          <AgendaCard
            event={item}
            width={cardW}
            height={cardH}
            saved={savedIds.has(item.id)}
            showDate={mode === 'week'}
            onPress={() => onOpen(item)}
          />
        </Animated.View>
      )}
      ListEmptyComponent={
        loading ? (
          <View style={styles.agendaEmpty}>
            <ActivityIndicator color={softUI.textSecondary} />
          </View>
        ) : (
          <View style={styles.agendaEmpty}>
            <Ionicons name="calendar-clear-outline" size={34} color={softUI.textSecondary} />
            <Text style={styles.agendaEmptyTitle}>{mode === 'week' ? 'Sin eventos esta semana' : 'Sin eventos este día'}</Text>
            <Text style={styles.agendaEmptyText}>Deslizá para ver {mode === 'week' ? 'otras semanas' : 'otros días'} o creá uno.</Text>
            <Pressable accessibilityRole="button" onPress={onCreate} style={({ pressed }) => [styles.agendaEmptyBtn, { opacity: pressed ? 0.85 : 1 }]}>
              <Text style={styles.agendaEmptyBtnText}>Crear evento</Text>
            </Pressable>
          </View>
        )
      }
    />
  );
}

function MonthChips({ month, onSelect }: { month: Date; onSelect: (m: Date) => void }) {
  const ref = useRef<ScrollViewInstance>(null);
  const base = new Date();
  const months = useMemo(
    () => Array.from({ length: 19 }, (_, i) => new Date(base.getFullYear(), base.getMonth() - 6 + i, 1)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const selIdx = months.findIndex((m) => m.getFullYear() === month.getFullYear() && m.getMonth() === month.getMonth());
  useEffect(() => {
    if (selIdx >= 0) ref.current?.scrollTo({ x: Math.max(0, selIdx * 74 - 100), animated: true });
  }, [selIdx]);
  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.monthChips}
    >
      {months.map((m, i) => {
        const sel = i === selIdx;
        const showYear = i === 0 || m.getMonth() === 0 || sel;
        const label = format(m, showYear ? 'MMM yyyy' : 'MMM', { locale: es });
        return (
          <Pressable
            key={m.getTime()}
            accessibilityRole="button"
            accessibilityState={{ selected: sel }}
            onPress={() => onSelect(m)}
            style={[styles.monthChip, sel && styles.monthChipOn]}
          >
            <Text style={[styles.monthChipText, sel && styles.monthChipTextOn]}>{label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Vista mes: grilla L–D con los eventos como etiquetas de color. */
function MonthView({
  month,
  events,
  now,
  onPickDay,
  onOpen,
}: {
  month: Date;
  events: Event[];
  now: Date;
  onPickDay: (d: Date) => void;
  onOpen: (e: Event) => void;
}) {
  const gridStart = startOfWeek(month);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((((month.getDay() + 6) % 7) + daysInMonth) / 7);
  const MAX = 3;

  return (
    <Animated.View key={month.getTime()} entering={FadeIn.duration(150)} style={{ flex: 1, paddingBottom: TAB_BAR_SPACE + spacing(2) }}>
      <View style={styles.monthWeekdays}>
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
          <Text key={i} style={styles.monthWeekday}>{d}</Text>
        ))}
      </View>
      {Array.from({ length: weeks }, (_, w) => (
        <View key={w} style={styles.monthRow}>
          {Array.from({ length: 7 }, (_, c) => {
            const d = addDays(gridStart, w * 7 + c);
            const inMonth = d.getMonth() === month.getMonth();
            const isToday = sameDay(d, now);
            const list = eventsOnDay(events, d);
            const extra = list.length - MAX;
            return (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityLabel={`${format(d, "EEEE d 'de' MMMM", { locale: es })}, ${list.length} eventos`}
                onPress={() => onPickDay(d)}
                style={styles.monthCell}
              >
                <View style={[styles.monthNum, isToday && { backgroundColor: palette.feedAzul }]}>
                  <Text
                    style={[
                      styles.monthNumText,
                      !inMonth && { color: softUI.textSecondary, opacity: 0.5 },
                      isToday && { color: palette.blanco, fontFamily: fonts.bodyBold },
                    ]}
                  >
                    {d.getDate()}
                  </Text>
                </View>
                {list.slice(0, extra > 0 ? MAX - 1 : MAX).map((e, i, shown) => (
                  <Pressable
                    key={e.id}
                    accessibilityRole="button"
                    accessibilityLabel={e.title}
                    onPress={() => onOpen(e)}
                    style={[styles.monthChipEvent, { backgroundColor: distinctColors(shown)[i], opacity: inMonth ? 1 : 0.5 }]}
                  >
                    <Text style={styles.monthChipEventText} numberOfLines={1}>{e.title}</Text>
                  </Pressable>
                ))}
                {extra > 0 ? <Text style={styles.monthMore}>+{extra + 1}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ))}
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

export function EventsScreen({ onBack }: { onBack?: () => void }) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const profile = useSession((s) => s.profile);
  const province = profile?.province;
  const isFiltered = !!(province && province !== 'Argentina');

  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [mode, setMode] = useState<CalMode>('week');

  // Una query por mes: las 6 semanas de la grilla del mes del día elegido
  // (cubre también la semana del día aunque cruce de mes).
  const monthStart = new Date(day.getFullYear(), day.getMonth(), 1);
  const gridStart = startOfWeek(monthStart);
  const gridEnd = addDays(gridStart, 42);
  const events = useEventsInRange(gridStart, gridEnd, province);
  const weekStart = startOfWeek(day);
  const rsvps = useMyRsvps();
  const savedIds = useMemo(() => new Set((rsvps.data ?? []).map((r) => r.event_id)), [rsvps.data]);

  // Reloj para la línea de "ahora" y el estado en vivo.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  // Swipe horizontal = mes anterior / siguiente. Día y Semana no se deslizan:
  // muestran ese día o esa semana y nada más.
  const swipe = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .enabled(mode === 'month')
        .maxPointers(1)
        .activeOffsetX([-25, 25])
        .failOffsetY([-15, 15])
        .onEnd((e) => {
          if (Math.abs(e.translationX) < 60) return;
          const dir = e.translationX < 0 ? 1 : -1;
          setDay((d) =>
            mode === 'month'
              ? new Date(d.getFullYear(), d.getMonth() + dir, 1)
              : addDays(d, mode === 'week' ? 7 * dir : dir)
          );
        }),
    [mode]
  );

  const openEvent = (e: Event) => router.push({ pathname: '/events/[id]', params: { id: e.id } });
  const sameYear = day.getFullYear() === now.getFullYear();
  const monthTitle = capitalize(format(day, sameYear ? 'LLLL' : 'LLLL yyyy', { locale: es }));

  if (searching) {
    return <SearchView province={province} onClose={() => setSearching(false)} onOpen={openEvent} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      {/* Barra superior */}
      <View style={[styles.topBar, { paddingTop: insets.top + spacing(2) }]}>
        {onBack ? <CircleButton icon="chevron-back" label="Volver" onPress={onBack} /> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${monthTitle}, ${pickerOpen ? 'cerrar' : 'abrir'} calendario del mes`}
          onPress={() => (mode === 'month' ? undefined : setPickerOpen((v) => !v))}
          style={styles.monthBtn}
        >
          <Text style={styles.monthTitle} numberOfLines={1}>{monthTitle}</Text>
          {mode !== 'month' ? (
            <Ionicons name={pickerOpen ? 'caret-up' : 'caret-down'} size={14} color={softUI.textPrimary} />
          ) : null}
        </Pressable>
        <View style={styles.pillGroup}>
          <Pressable accessibilityRole="button" accessibilityLabel="Buscar eventos" onPress={() => setSearching(true)} hitSlop={4} style={styles.pillBtn}>
            <Ionicons name="search" size={21} color={softUI.textPrimary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ir a hoy"
            onPress={() => {
              setDay(startOfDay(new Date()));
              setPickerOpen(false);
            }}
            hitSlop={4}
            style={styles.pillBtn}
          >
            <TodayIcon />
          </Pressable>
        </View>
      </View>

      <View style={styles.modeWrap}>
        <ModeSwitch
          mode={mode}
          onChange={(m) => {
            setMode(m);
            setPickerOpen(false);
          }}
        />
      </View>
      {mode === 'month' ? (
        <View style={styles.modeWrap}>
          <MonthChips month={monthStart} onSelect={(m) => setDay(m)} />
        </View>
      ) : null}

      {pickerOpen && mode !== 'month' ? (
        <MonthPicker
          selected={day}
          province={province}
          onSelect={(d) => {
            setDay(startOfDay(d));
            setPickerOpen(false);
          }}
        />
      ) : null}

      {events.isError ? (
        <ErrorBanner
          message={`No pudimos cargar los eventos: ${events.error?.message ?? ''}`}
          onRetry={() => void events.refetch()}
        />
      ) : null}

      <GestureDetector gesture={swipe}>
        {mode === 'month' ? (
          <View style={{ flex: 1 }}>
            <MonthView
              month={monthStart}
              events={events.data ?? []}
              now={now}
              onOpen={openEvent}
              onPickDay={(d) => {
                setDay(startOfDay(d));
                setMode('day');
              }}
            />
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <AgendaView
              mode={mode}
              day={day}
              weekStart={weekStart}
              events={events.data ?? []}
              savedIds={savedIds}
              loading={events.isLoading}
              onOpen={openEvent}
              onCreate={() => router.push('/events/new')}
            />
          </View>
        )}
      </GestureDetector>

      {/* Crear evento */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Crear evento"
        onPress={() => router.push('/events/new')}
        style={({ pressed }) => [styles.fab, { opacity: pressed ? 0.85 : 1 }]}
      >
        <LinearGradient colors={avatarGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 18 }]} />
        <Ionicons name="add" size={34} color={softUI.bgMain} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  agendaCard: {
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: softUI.bgCard,
  },
  agendaArt: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: spacing(16),
  },
  agendaArtDay: {
    fontFamily: fonts.bodyBold,
    fontSize: 92,
    lineHeight: 100,
    letterSpacing: -3,
    color: softUI.textPrimary,
  },
  agendaArtMonth: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    letterSpacing: 2,
    color: softUI.textPrimary,
  },
  agendaShade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  agendaTop: {
    position: 'absolute',
    top: spacing(4),
    left: spacing(4),
    right: spacing(4),
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  agendaChip: {
    height: 30,
    paddingHorizontal: spacing(3),
    borderRadius: 15,
    backgroundColor: `${softUI.bgMain}B3`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agendaChipText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    color: softUI.textPrimary,
  },
  agendaBottom: {
    position: 'absolute',
    left: spacing(4),
    right: spacing(4),
    bottom: spacing(4),
    gap: spacing(1.5),
  },
  agendaTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 23,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: softUI.textPrimary,
  },
  agendaMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  agendaMeta: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13.5,
    color: `${softUI.textPrimary}CC`,
  },
  agendaMetaRight: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textPrimary,
  },
  agendaEmpty: {
    alignItems: 'center',
    gap: spacing(2),
    paddingVertical: spacing(16),
  },
  agendaEmptyTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
  },
  agendaEmptyText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textSecondary,
    textAlign: 'center',
    paddingHorizontal: spacing(4),
  },
  agendaEmptyBtn: {
    marginTop: spacing(2),
    height: 44,
    paddingHorizontal: spacing(5),
    borderRadius: 22,
    backgroundColor: softUI.accent,
    justifyContent: 'center',
  },
  agendaEmptyBtnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14.5,
    color: softUI.bgMain,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(3),
    backgroundColor: softUI.bgCard,
  },
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    paddingLeft: spacing(1),
  },
  modeWrap: {
    backgroundColor: softUI.bgCard,
    paddingBottom: spacing(2),
  },
  modeRow: {
    flexDirection: 'row',
    marginHorizontal: spacing(4),
    padding: 3,
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.bgCardHover,
  },
  modeBtn: {
    flex: 1,
    height: 32,
    borderRadius: softUI.radiusPill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnOn: {
    backgroundColor: softUI.accent,
  },
  modeText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textSecondary,
  },
  modeTextOn: {
    color: softUI.bgMain,
  },
  monthChips: {
    gap: spacing(2),
    paddingHorizontal: spacing(4),
    paddingTop: spacing(1),
  },
  monthChip: {
    height: 32,
    paddingHorizontal: spacing(3.5),
    borderRadius: softUI.radiusPill,
    borderWidth: 1,
    borderColor: softUI.borderSoft,
    justifyContent: 'center',
  },
  monthChipOn: {
    backgroundColor: palette.feedAzul,
    borderColor: palette.feedAzul,
  },
  monthChipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textSecondary,
  },
  monthChipTextOn: {
    color: palette.blanco,
  },
  monthWeekdays: {
    flexDirection: 'row',
    paddingVertical: spacing(2),
  },
  monthWeekday: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  monthRow: {
    flex: 1,
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: softUI.borderSoft,
  },
  monthCell: {
    flex: 1,
    alignItems: 'stretch',
    paddingTop: 3,
    paddingHorizontal: 1.5,
    gap: 2,
    overflow: 'hidden',
  },
  monthNum: {
    alignSelf: 'center',
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  monthNumText: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textPrimary,
  },
  monthChipEvent: {
    borderRadius: 4,
    paddingHorizontal: 3,
    paddingVertical: 1.5,
  },
  monthChipEventText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 10,
    color: softUI.bgMain,
  },
  monthMore: {
    fontFamily: fonts.bodyMedium,
    fontSize: 10,
    color: softUI.textSecondary,
    paddingHorizontal: 3,
  },
  weekHeader: {
    flexDirection: 'row',
    backgroundColor: softUI.bgCard,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: softUI.borderSoft,
    paddingBottom: spacing(2),
  },
  weekHeadCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  weekHeadDay: {
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    color: softUI.textSecondary,
  },
  weekHeadNum: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekHeadNumText: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  weekCols: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  weekCol: {
    flex: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: softUI.dividerSoft,
  },
  weekColToday: {
    backgroundColor: `${palette.feedAzul}12`,
  },
  blockCompact: {
    borderRadius: 4,
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  blockTitleCompact: {
    fontSize: 10,
    lineHeight: 12,
  },
  monthTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 24,
    color: softUI.textPrimary,
    flexShrink: 1,
  },
  pillGroup: {
    flexDirection: 'row',
    backgroundColor: softUI.bgCardHover,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(1),
  },
  pillBtn: {
    width: 42,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayNumber: {
    position: 'absolute',
    top: 8,
    fontFamily: fonts.bodyBold,
    fontSize: 9,
    color: softUI.textPrimary,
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
  dayHeader: {
    flexDirection: 'row',
    backgroundColor: softUI.bgCard,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: softUI.borderSoft,
    minHeight: 76,
  },
  dayLabel: {
    width: LABEL_W,
    alignItems: 'center',
    paddingTop: spacing(3),
    gap: spacing(1),
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: softUI.borderSoft,
  },
  weekday: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  dayNumberWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumber: {
    fontFamily: fonts.body,
    fontSize: 22,
    color: softUI.textPrimary,
  },
  allDay: {
    flex: 1,
    paddingTop: spacing(3),
    paddingHorizontal: spacing(1),
    paddingBottom: spacing(2),
    gap: spacing(1),
  },
  allDayBlock: {
    backgroundColor: palette.eventoBloque,
    borderRadius: 6,
    paddingHorizontal: spacing(2.5),
    paddingVertical: 4,
  },
  scope: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 'auto',
    alignSelf: 'flex-end',
    paddingHorizontal: spacing(2),
  },
  scopeText: {
    fontFamily: fonts.body,
    fontSize: 11.5,
    color: softUI.textSecondary,
  },
  hourRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    height: 16,
    marginTop: -8,
  },
  hourLabel: {
    width: LABEL_W - 6,
    textAlign: 'right',
    paddingRight: spacing(2),
    fontFamily: fonts.body,
    fontSize: 11.5,
    color: softUI.textSecondary,
  },
  hourLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: softUI.borderSoft,
  },
  gridDivider: {
    position: 'absolute',
    left: LABEL_W,
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: softUI.borderSoft,
  },
  eventsLayer: {
    position: 'absolute',
    left: LABEL_W + 2,
    right: spacing(2),
    top: 0,
    bottom: 0,
  },
  block: {
    position: 'absolute',
    backgroundColor: palette.eventoBloque,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: softUI.bgMain,
    paddingHorizontal: spacing(2.5),
    paddingVertical: 3,
    overflow: 'hidden',
  },
  blockTitle: {
    flexShrink: 1,
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.bgMain,
  },
  blockMeta: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.bgMain,
    opacity: 0.8,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: palette.rojo,
  },
  nowLine: {
    position: 'absolute',
    left: LABEL_W - 5,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: -5,
  },
  nowDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  fab: {
    position: 'absolute',
    right: spacing(5),
    bottom: TAB_BAR_SPACE + spacing(6),
    width: 62,
    height: 62,
    borderRadius: 18,
    backgroundColor: palette.avatarVioleta,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: softUI.bgMain,
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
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
});
