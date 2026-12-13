/**
 * Detalle de un evento: portada a sangre con botones de vidrio flotantes
 * (volver / compartir / eliminar) y chip de fecha, título con lugar y
 * horario, fila social (quiénes lo guardaron, priorizando gente que seguís),
 * pestañas Detalles / Guardaron y barra inferior con "Abrir link" +
 * "Guardar".
 */
import React, { useMemo, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

import * as Clipboard from 'expo-clipboard';
import { ErrorBanner } from '@/components/ui';
import { showToast } from '@/components/Toast';
import { Skeleton } from '@/components/Effects';
import { useMediaUrl } from '@/lib/media';
import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { UserRow } from '@/features/community/components/UserRow';
import { GlassButton } from '@/features/community/components/ProfileView';
import { eventColor, useEventCountdown } from '@/features/events/components/EventsScreen';
import { useFollowingIds } from '@/features/social/hooks';
import { useSession } from '@/stores/session';
import { fonts, palette, softUI, spacing } from '@/theme';
import {
  useDeleteEvent,
  useEvent,
  useEventSavers,
  useMyRsvps,
  useToggleRsvp,
  shareEvent,
  type EventSaver,
} from '@/features/events/hooks';
import { ExpandFromOrigin, useCloseExpanded } from '@/components/ExpandFromOrigin';
import { usePublicProfile } from '@/features/community/hooks';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Tab = 'info' | 'saved';

const HERO_H = 300;
/** Portada por defecto de los eventos sin foto (la ilustración del login). */
const DEFAULT_EVENT_COVER = require('../../assets/login-bg.jpg');
const STACK_AVATAR = 34;

/** Rango horario: "19:00 – 21:00 hs" o "19:00 hs". */
function timeLabel(startsAt: string, endsAt: string | null): string {
  const s = format(new Date(startsAt), 'HH:mm');
  return endsAt ? `${s} – ${format(new Date(endsAt), 'HH:mm')} hs` : `${s} hs`;
}

function firstName(u: EventSaver): string {
  return (u.display_name || u.username).split(' ')[0] ?? u.username;
}

const STACK_MAX = 5;

/**
 * Texto de la fila social. `list` viene ordenada: vos primero (si lo
 * guardaste), después la gente que seguís y el resto.
 */
function socialLine(list: EventSaver[], meId: string | undefined, followed: Set<string>): string {
  const meSaved = list.some((u) => u.id === meId);
  const others = list.filter((u) => u.id !== meId);
  const name = (u: EventSaver) => (followed.has(u.id) ? `${firstName(u)} (lo seguís)` : firstName(u));
  if (others.length === 0) return 'Lo guardaste vos';
  if (others.length === 1) return meSaved ? `Vos y ${name(others[0]!)} lo guardaron` : `${name(others[0]!)} lo guardó`;
  const shown = (meSaved ? ['Vos'] : []).concat(others.slice(0, meSaved ? 1 : 2).map(name));
  const rest = list.length - shown.length;
  return `${shown.join(', ')} y ${rest} ${rest === 1 ? 'persona más' : 'más'} lo guardaron`;
}

/** Badge con la cuenta regresiva (días, horas, minutos) hasta que empieza. */
function Countdown({ startsAt, endsAt }: { startsAt: string; endsAt: string | null }) {
  const c = useEventCountdown(startsAt, endsAt);
  return (
    <View
      style={[styles.glassChip, c.state === 'live' && { backgroundColor: palette.rojo }]}
      accessibilityLabel={c.state === 'upcoming' ? `Empieza en ${c.label}` : c.label}
    >
      <Ionicons name={c.state === 'live' ? 'radio-outline' : 'time-outline'} size={13} color={softUI.textPrimary} />
      <Text style={styles.glassChipText}>{c.state === 'upcoming' ? `Empieza en ${c.label}` : c.label}</Text>
    </View>
  );
}

function InfoRow({
  icon,
  title,
  subtitle,
  onPress,
  action,
  color = softUI.textPrimary,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  /** Botón a la derecha (p. ej. "Copiar"). */
  action?: React.ReactNode;
  color?: string;
}) {
  const content = (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.infoTitle, onPress && { color }]} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={styles.infoSub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {onPress ? <Ionicons name="open-outline" size={16} color={softUI.textSecondary} /> : null}
      {action}
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      {content}
    </Pressable>
  ) : (
    content
  );
}

export default function EventDetailScreen() {
  return (
    <ExpandFromOrigin bg={softUI.bgMain} fallbackHref="/events">
      <EventDetailContent />
    </ExpandFromOrigin>
  );
}

function EventDetailContent() {
  const router = useRouter();
  const close = useCloseExpanded();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession((s) => s.session?.user.id);

  const event = useEvent(id);
  const rsvpsQuery = useMyRsvps();
  const toggleRsvp = useToggleRsvp();
  const deleteEvent = useDeleteEvent();
  const savers = useEventSavers(useMemo(() => (id ? [id] : []), [id]));
  const followingIds = useFollowingIds();
  const cover = useMediaUrl(event.data?.cover_key);
  const [coverLoaded, setCoverLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>('info');

  // Portada que se pliega con el scroll (como las burbujas de Chats).
  const heroFull = HERO_H + insets.top;
  // Plegada: botones de arriba + chips (fecha y "empieza en").
  const heroMin = insets.top + spacing(2) + 44 + spacing(3) + 36 + spacing(4);
  const collapse = heroFull - heroMin;
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((ev) => {
    scrollY.value = ev.contentOffset.y;
  });
  const heroStyle = useAnimatedStyle(() => {
    const y = scrollY.value;
    // Arriba de todo y tirando: se estira. Bajando: se achica hasta heroMin.
    return { height: y < 0 ? heroFull - y : heroFull - Math.min(y, collapse) };
  });
  const imageStyle = useAnimatedStyle(() => {
    const y = scrollY.value;
    // La imagen mide siempre heroFull (no se achica con el contenedor): así
    // al plegarse sigue tapando todo el alto visible y no queda fondo negro.
    return {
      transform:
        y < 0
          ? [{ translateY: -y / 2 }, { scale: 1 + -y / heroFull }]
          : [{ translateY: -Math.min(y, collapse) * 0.35 }],
    };
  });
  const dimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, collapse], [0, 0.25], Extrapolation.CLAMP),
  }));

  const e = event.data;
  const creator = usePublicProfile(e?.created_by ?? undefined);
  const isSaved = (rsvpsQuery.data ?? []).some((r) => r.event_id === id && r.notify);
  const isOwner = !!e && e.created_by === userId;

  // Guardaron: vos primero, después la gente que seguís y el resto.
  const { list, followed, followingSet } = useMemo(() => {
    const all = savers.data?.get(id ?? '') ?? [];
    const following = new Set(followingIds.data ?? []);
    const me = all.filter((u) => u.id === userId);
    const f = all.filter((u) => u.id !== userId && following.has(u.id));
    const rest = all.filter((u) => u.id !== userId && !following.has(u.id));
    return { list: [...me, ...f, ...rest], followed: f, followingSet: following };
  }, [savers.data, id, followingIds.data, userId]);
  const social = list.length ? socialLine(list, userId, followingSet) : null;

  const confirmDelete = () => {
    if (!e) return;
    Alert.alert('Eliminar evento', `¿Eliminar "${e.title}"? Esta acción no se puede deshacer.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => deleteEvent.mutate(e.id, { onSuccess: close }),
      },
    ]);
  };

  const topBar = (
    <View style={[styles.topBar, { top: insets.top + spacing(2) }]}>
      <GlassButton icon="chevron-back" accessibilityLabel="Volver" onPress={close} />
      <View style={{ flex: 1 }} />
      {e ? (
        <View style={{ flexDirection: 'row', gap: spacing(2) }}>
          <GlassButton icon="share-outline" accessibilityLabel="Compartir evento" onPress={() => void shareEvent(e)} />
          {isOwner ? (
            <GlassButton
              icon="create-outline"
              accessibilityLabel="Editar evento"
              onPress={() => router.push({ pathname: '/events/new', params: { id: e.id } })}
            />
          ) : null}
          {isOwner ? <GlassButton icon="trash-outline" accessibilityLabel="Eliminar evento" onPress={confirmDelete} /> : null}
        </View>
      ) : null}
    </View>
  );

  if (event.isLoading || event.isError || !e) {
    return (
      <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
        <Stack.Screen options={{ headerShown: false }} />
        {event.isLoading ? (
          <View style={{ gap: spacing(4) }}>
            <Skeleton style={[styles.hero, { height: HERO_H + insets.top }]} />
            <View style={{ paddingHorizontal: spacing(5), gap: spacing(3) }}>
              <Skeleton style={{ height: 30, width: '75%', borderRadius: 8 }} />
              <Skeleton style={{ height: 16, width: '50%', borderRadius: 6 }} />
              <Skeleton style={{ height: 40, width: '65%', borderRadius: 20 }} />
            </View>
          </View>
        ) : (
          <View style={{ paddingTop: insets.top + 70 }}>
            <ErrorBanner message="No pudimos cargar este evento." onRetry={() => event.refetch()} />
          </View>
        )}
        {topBar}
      </View>
    );
  }

  const color = eventColor(e);
  const starts = new Date(e.starts_at);
  const typeColor = e.is_online ? palette.feedAzul : palette.eventoBloque;
  const place = e.is_online ? 'Online' : [e.location, e.province].filter(Boolean).join(' · ') || 'Presencial';
  // Hasta 5 avatares apilados; el 6º círculo dice cuántos más hay.
  const stack = list.slice(0, STACK_MAX);

  return (
    <View style={{ flex: 1, backgroundColor: softUI.bgMain }}>
      <Stack.Screen options={{ headerShown: false }} />
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: heroFull, paddingBottom: insets.bottom + 110 }}
        scrollIndicatorInsets={{ top: heroMin }}
        showsVerticalScrollIndicator={false}
      >

        <View style={styles.body}>
          {/* Título + lugar / horario */}
          <View style={{ gap: spacing(2) }}>
            <Text style={styles.title}>{e.title}</Text>
            <View style={styles.metaRow}>
              <View style={styles.meta}>
                <Ionicons name={e.is_online ? 'globe-outline' : 'location-outline'} size={14} color={softUI.textSecondary} />
                <Text style={styles.metaText} numberOfLines={1}>{place}</Text>
              </View>
              <View style={styles.meta}>
                <Ionicons name="time-outline" size={14} color={softUI.textSecondary} />
                <Text style={styles.metaText}>{timeLabel(e.starts_at, e.ends_at)}</Text>
              </View>
            </View>
          </View>

          {/* Quién lo organiza (tocá para ver su perfil) */}
          {creator.data ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Organiza ${creator.data.display_name}. Ver perfil`}
              onPress={() => router.push(`/user/${creator.data!.id}`)}
              style={({ pressed }) => [styles.organizer, { opacity: pressed ? 0.75 : 1 }]}
            >
              <KeyAvatar name={creator.data.display_name} avatarKey={creator.data.avatar_key} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.organizerLabel}>{isOwner ? 'Lo organizás vos' : 'Organiza'}</Text>
                <Text style={styles.organizerName} numberOfLines={1}>
                  {creator.data.display_name}
                  <Text style={styles.organizerUser}>  @{creator.data.username}</Text>
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={softUI.textSecondary} />
            </Pressable>
          ) : null}

          {/* Fila social: solo si alguien lo guardó */}
          {social ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${social}. Ver quiénes lo guardaron`}
              onPress={() => setTab('saved')}
              style={({ pressed }) => [styles.socialRow, { opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={{ flexDirection: 'row' }}>
                {stack.map((u, i) => (
                  <View key={u.id} style={[styles.stackItem, i > 0 && { marginLeft: -10 }]}>
                    <KeyAvatar name={u.display_name} avatarKey={u.avatar_key} size={STACK_AVATAR} />
                  </View>
                ))}
                {list.length > STACK_MAX ? (
                  <View style={[styles.stackItem, styles.stackMore, { marginLeft: -10 }]}>
                    <Text style={styles.stackMoreText}>+{list.length - STACK_MAX}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.socialMain, { flex: 1 }]} numberOfLines={2}>{social}</Text>
            </Pressable>
          ) : null}

          {/* Pestañas */}
          <View style={styles.tabs}>
            {([
              { key: 'info', label: 'Detalles' },
              { key: 'saved', label: list.length ? `Guardaron · ${list.length}` : 'Guardaron' },
            ] as const).map((tb) => {
              const sel = tab === tb.key;
              return (
                <Pressable
                  key={tb.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: sel }}
                  onPress={() => setTab(tb.key)}
                  style={[styles.tab, sel && styles.tabSel]}
                >
                  <Text style={[styles.tabText, sel && styles.tabTextSel]}>{tb.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {tab === 'info' ? (
            <View style={{ gap: spacing(5) }}>
              <View style={{ gap: spacing(2) }}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>Sobre el evento</Text>
                  <View style={[styles.typeChip, { backgroundColor: `${typeColor}26` }]}>
                    <Text style={[styles.typeChipText, { color: typeColor }]}>{e.is_online ? 'Online' : 'Presencial'}</Text>
                  </View>
                </View>
                <Text style={styles.description}>
                  {e.description?.trim() || 'El organizador no agregó una descripción.'}
                </Text>
              </View>

              <View style={{ gap: spacing(2) }}>
                <Text style={styles.sectionTitle}>Cuándo y dónde</Text>
                <View style={styles.card}>
                  <InfoRow
                    icon="calendar-outline"
                    title={capitalize(format(starts, "EEEE d 'de' MMMM yyyy", { locale: es }))}
                    subtitle={timeLabel(e.starts_at, e.ends_at)}
                  />
                  <View style={styles.sep} />
                  <InfoRow
                    icon={e.is_online ? 'globe-outline' : 'location-outline'}
                    title={e.is_online ? 'Evento online' : e.location || 'Presencial'}
                    subtitle={e.is_online ? 'Desde donde quieras' : e.province ?? undefined}
                    action={
                      !e.is_online && e.location ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Copiar dirección"
                          onPress={() => {
                            void Clipboard.setStringAsync([e.location, e.province].filter(Boolean).join(', '));
                            showToast({ title: 'Dirección copiada', icon: 'copy-outline' });
                          }}
                          hitSlop={6}
                          style={({ pressed }) => [styles.copyBtn, { opacity: pressed ? 0.7 : 1 }]}
                        >
                          <Ionicons name="copy-outline" size={14} color={softUI.textPrimary} />
                          <Text style={styles.copyBtnText}>Copiar</Text>
                        </Pressable>
                      ) : undefined
                    }
                  />
                  {e.link ? (
                    <>
                      <View style={styles.sep} />
                      <InfoRow
                        icon="link-outline"
                        title={e.link.replace(/^https?:\/\/(www\.)?/, '')}
                        subtitle="Abrir link del evento"
                        color={palette.feedAzul}
                        onPress={() => void Linking.openURL(e.link!)}
                      />
                    </>
                  ) : null}
                </View>
              </View>
            </View>
          ) : list.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="bookmark-outline" size={28} color={softUI.textSecondary} />
              <Text style={styles.emptyText}>Todavía nadie lo guardó. ¡Sé el primero!</Text>
            </View>
          ) : (
            <View style={[styles.card, { paddingVertical: spacing(1) }]}>
              {list.map((u) => (
                <UserRow
                  key={u.id}
                  user={u}
                  onPress={() => router.push(`/user/${u.id}`)}
                  accessibilityLabel={`Ver perfil de ${u.display_name}`}
                  right={
                    followed.includes(u) ? (
                      <View style={styles.followTag}>
                        <Text style={styles.followTagText}>Seguís</Text>
                      </View>
                    ) : undefined
                  }
                />
              ))}
            </View>
          )}
        </View>
      </Animated.ScrollView>

      {/* Portada a sangre: se pliega al bajar (queda la fecha y el "empieza en")
          y se estira si tirás hacia abajo estando arriba. */}
      <Animated.View style={[styles.hero, styles.heroFloat, heroStyle]}>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: heroFull }, imageStyle]}>
          {e.cover_key ? (
            <>
              {!coverLoaded ? <Skeleton style={StyleSheet.absoluteFill} /> : null}
              {cover.url ? (
                <Image
                  source={{ uri: cover.url }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={150}
                  onLoad={() => setCoverLoaded(true)}
                />
              ) : null}
            </>
          ) : (
            <Image source={DEFAULT_EVENT_COVER} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
          )}
        </Animated.View>
        {/* Se oscurece al plegarse para que se lean los chips */}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: softUI.bgMain }, dimStyle]} />
        {/* Sombra arriba para que se lean los botones */}
        <LinearGradient colors={[`${softUI.bgMain}99`, `${softUI.bgMain}00`]} style={[styles.heroShade, { height: insets.top + 90 }]} />

        <View style={styles.heroChips}>
          <View style={[styles.dateChip, { backgroundColor: color }]}>
            <Ionicons name="calendar" size={13} color={softUI.bgMain} />
            <Text style={styles.dateChipText}>
              {format(starts, 'EEE d MMM', { locale: es }).replace(/\./g, '').toUpperCase()}
            </Text>
          </View>
          <Countdown startsAt={e.starts_at} endsAt={e.ends_at} />
        </View>
      </Animated.View>

      {topBar}

      {/* Barra inferior */}
      <View style={[styles.ctaBar, { paddingBottom: insets.bottom + spacing(3) }]}>
        {e.link ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Abrir link del evento"
            onPress={() => void Linking.openURL(e.link!)}
            style={({ pressed }) => [styles.cta, styles.ctaDark, { opacity: pressed ? 0.85 : 1 }]}
          >
            <Ionicons name="link-outline" size={18} color={softUI.textPrimary} />
            <Text style={[styles.ctaText, { color: softUI.textPrimary }]}>Abrir link</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isSaved ? 'Quitar de guardados' : 'Guardar evento: te avisamos 1 hora antes'}
          onPress={() => toggleRsvp.mutate({ eventId: e.id, notify: !isSaved })}
          style={({ pressed }) => [styles.cta, isSaved && styles.ctaDark, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Ionicons name={isSaved ? 'bookmark' : 'bookmark-outline'} size={18} color={isSaved ? softUI.textPrimary : softUI.bgMain} />
          <Text style={[styles.ctaText, isSaved && { color: softUI.textPrimary }]}>{isSaved ? 'Guardado' : 'Guardar evento'}</Text>
        </Pressable>
      </View>
      {isSaved ? (
        <Text style={[styles.savedHint, { bottom: insets.bottom + spacing(3) + 58 }]} pointerEvents="none">
          Te avisamos 1 h antes
        </Text>
      ) : null}

    </View>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const styles = StyleSheet.create({
  topBar: {
    position: 'absolute',
    left: spacing(4),
    right: spacing(4),
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroFloat: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  hero: {
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
    backgroundColor: softUI.bgCard,
  },
  heroShade: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  heroDate: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMonth: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    letterSpacing: 2,
    color: softUI.textPrimary,
  },
  heroDay: {
    fontFamily: fonts.bodyBold,
    fontSize: 96,
    lineHeight: 104,
    letterSpacing: -3,
    color: softUI.textPrimary,
  },
  heroWeekday: {
    fontFamily: fonts.bodyMedium,
    fontSize: 16,
    color: softUI.textPrimary,
  },
  heroChips: {
    position: 'absolute',
    left: spacing(4),
    right: spacing(4),
    bottom: spacing(4),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  glassChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: spacing(3),
    borderRadius: 16,
    backgroundColor: `${softUI.bgMain}99`,
  },
  glassChipText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    color: softUI.textPrimary,
  },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: spacing(3.5),
    borderRadius: 17,
  },
  dateChipText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    letterSpacing: 0.4,
    color: softUI.bgMain,
  },
  body: {
    paddingHorizontal: spacing(5),
    paddingTop: spacing(5),
    gap: spacing(5),
  },
  title: {
    fontFamily: fonts.bodyBold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.4,
    color: softUI.textPrimary,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing(4),
    rowGap: spacing(1),
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
  },
  metaText: {
    fontFamily: fonts.body,
    fontSize: 13.5,
    color: softUI.textSecondary,
    flexShrink: 1,
  },
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
  },
  stackItem: {
    width: STACK_AVATAR + 4,
    height: STACK_AVATAR + 4,
    borderRadius: (STACK_AVATAR + 4) / 2,
    borderWidth: 2,
    borderColor: softUI.bgMain,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stackMore: {
    backgroundColor: softUI.bgCardHover,
  },
  stackMoreText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11.5,
    color: softUI.textPrimary,
  },
  socialMain: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  socialSub: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
    marginTop: 1,
  },
  tabs: {
    flexDirection: 'row',
    gap: spacing(2),
  },
  tab: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabSel: {
    backgroundColor: softUI.accent,
    borderColor: softUI.accent,
  },
  tabText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  tabTextSel: {
    fontFamily: fonts.bodyBold,
    color: softUI.bgMain,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  sectionTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 17,
    color: softUI.textPrimary,
  },
  typeChip: {
    height: 24,
    paddingHorizontal: spacing(2.5),
    borderRadius: 12,
    justifyContent: 'center',
  },
  typeChipText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
  },
  description: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: softUI.textSecondary,
  },
  card: {
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    overflow: 'hidden',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    padding: spacing(4),
  },
  infoIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTitle: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: softUI.textPrimary,
  },
  infoSub: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
    marginTop: 2,
  },
  sep: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: softUI.dividerSoft,
    marginLeft: spacing(4) + 40 + spacing(3),
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: spacing(3),
    borderRadius: 16,
    backgroundColor: softUI.bgCardHover,
  },
  copyBtnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    color: softUI.textPrimary,
  },
  followTag: {
    height: 24,
    paddingHorizontal: spacing(2.5),
    borderRadius: 12,
    backgroundColor: `${palette.feedAzul}26`,
    justifyContent: 'center',
  },
  followTagText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11.5,
    color: palette.feedAzul,
  },
  empty: {
    alignItems: 'center',
    gap: spacing(2),
    paddingVertical: spacing(8),
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  ctaBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: spacing(2.5),
    paddingHorizontal: spacing(4),
    paddingTop: spacing(3),
    backgroundColor: softUI.bgMain,
  },
  cta: {
    flex: 1,
    height: 54,
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(2),
  },
  ctaDark: {
    backgroundColor: softUI.bgCardHover,
  },
  ctaText: {
    fontFamily: fonts.bodyBold,
    fontSize: 15.5,
    color: softUI.bgMain,
  },
  savedHint: {
    position: 'absolute',
    right: spacing(4),
    left: spacing(4),
    textAlign: 'center',
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  organizer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    padding: spacing(3),
    borderRadius: 18,
    backgroundColor: softUI.bgCard,
  },
  organizerLabel: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  organizerName: {
    fontFamily: fonts.bodyBold,
    fontSize: 15.5,
    color: softUI.textPrimary,
    marginTop: 1,
  },
  organizerUser: {
    fontFamily: fonts.body,
    fontSize: 13.5,
    color: softUI.textSecondary,
  },
});
