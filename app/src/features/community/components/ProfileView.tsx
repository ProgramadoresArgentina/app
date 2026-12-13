/**
 * Vista de perfil compartida (perfil propio en el tab Perfil y perfil público
 * en /user/[id]).
 *
 * Diseño: portada alta (cover_key; si no hay, la foto de perfil desenfocada)
 * que se funde con el fondo, con botones "glass" arriba; avatar cuadrado
 * redondeado con borde que pisa la portada; nombre y @usuario a la izquierda
 * y acciones a la derecha (círculo + pill); stats en línea; bio; pestañas
 * Publicaciones / Archivos / Actividad / Info. `children` va al final de Info.
 *
 * Se renderiza full-bleed: la pantalla NO debe darle padding horizontal ni
 * superior (la portada maneja el safe area).
 */
import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDistanceToNow, format } from 'date-fns';
import { es } from 'date-fns/locale';

import { Avatar } from '@/components/ui';
import { ActivityHeatmap, activityRangeDays } from '@/components/ActivityHeatmap';
import { useChatActivity } from '@/features/community/useChatActivity';
import { useCommentActivity, useMyLikes, useProfileCounts, useUserWallPosts } from '@/features/social/hooks';
import { CommentFeedItem, FeedItem, mergeTimeline } from '@/features/social/components/WallFeed';
import { useMediaUrl } from '@/lib/media';
import { avatarGradient, fonts, palette, softUI, spacing } from '@/theme';
import type { Profile } from '@/lib/types';
import { ProfileFiles } from '@/features/community/components/ProfileFiles';

type ProfileLike = Pick<
  Profile,
  'id' | 'display_name' | 'bio' | 'tech_stack' | 'province' | 'looking_for_work'
> &
  Partial<
    Pick<
      Profile,
      | 'username'
      | 'show_presence'
      | 'last_seen_at'
      | 'created_at'
      | 'is_global_admin'
      | 'website'
      | 'cover_key'
    >
  >;

const DEFAULT_COVER = require('../../../../assets/default-cover.jpg');
const AVATAR_SIZE = 104;
const COVER_H = 250;

/** 1234 → "1,2k" (estilo compacto para las stats). */
function compact(n: number): string {
  if (n < 1000) return String(n);
  const k = n / 1000;
  return `${k >= 10 ? Math.round(k) : k.toFixed(1).replace('.', ',')}k`;
}

/**
 * Nivel a partir de la actividad: mensajes del último año + posts y
 * seguidores con más peso. Curva cuadrática: cada nivel cuesta más.
 */
function levelFrom(xp: number): { level: number; progress: number } {
  const raw = Math.sqrt(xp / 15);
  return { level: Math.floor(raw) + 1, progress: raw - Math.floor(raw) };
}

/** Botón circular translúcido para la barra superior del perfil. */
export function GlassButton({
  icon,
  accessibilityLabel,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.glass, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={softUI.textPrimary} />
    </Pressable>
  );
}

/** Botones de acción del perfil (pill blanca primaria / pill oscura secundaria). */
export function ProfileActionButton({
  label,
  icon,
  primary,
  gradient,
  onPress,
  disabled,
}: {
  label: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  primary?: boolean;
  /** Fondo con el degradé de los avatares (texto oscuro). */
  gradient?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const color = primary || gradient ? softUI.bgMain : softUI.textPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.actionBtn,
        primary ? { backgroundColor: softUI.accent } : gradient ? { overflow: 'hidden' } : styles.actionBtnSecondary,
        { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
      ]}
    >
      {gradient ? (
        <LinearGradient colors={avatarGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      ) : null}
      {icon ? <Ionicons name={icon} size={16} color={color} /> : null}
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </Pressable>
  );
}

function Empty({ text }: { text: string }) {
  return <Text style={styles.empty}>{text}</Text>;
}

type Tab = 'posts' | 'archivos' | 'actividad' | 'info';
const TABS: { key: Tab; label: string }[] = [
  { key: 'posts', label: 'Publicaciones' },
  { key: 'archivos', label: 'Archivos' },
  { key: 'actividad', label: 'Actividad' },
  { key: 'info', label: 'Info' },
];

/** Link de portfolio: se muestra limpio (sin protocolo) y abre el browser. */
export function ProfileView({
  profile,
  avatarUrl,
  avatarLoading = false,
  topLeft,
  topRight,
  actions,
  postsHeader,
  children,
  scrollY: scrollYProp,
}: {
  profile: ProfileLike;
  avatarUrl: string | null;
  /** La URL del avatar se está resolviendo (skeleton). */
  avatarLoading?: boolean;
  /** Arriba a la izquierda, sobre la portada (GlassButton o similar). */
  topLeft?: React.ReactNode;
  /** Arriba a la derecha, sobre la portada (GlassButton). */
  topRight?: React.ReactNode;
  /** Acciones a la derecha del nombre (ProfileIconButton + ProfileActionButton). */
  actions?: React.ReactNode;
  /** Arriba de la pestaña Posts (en mi perfil: el composer del muro). */
  postsHeader?: React.ReactNode;
  /** Secciones extra al final de la pestaña Info. */
  children?: React.ReactNode;
  /** Scroll del contenedor (Animated.ScrollView): portada con parallax y barra fija al plegarse. */
  scrollY?: SharedValue<number>;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const showActivity = profile.show_presence !== false;
  const [tab, setTab] = useState<Tab>('posts');

  const cover = useMediaUrl(profile.cover_key);
  const counts = useProfileCounts(profile.id);
  const posts = useUserWallPosts(profile.id);
  const myComments = useCommentActivity({ userId: profile.id });
  // Línea de tiempo: sus publicaciones + sus comentarios (con lo que responden).
  const timeline = useMemo(() => mergeTimeline(posts.data ?? [], myComments.data, false), [posts.data, myComments.data]);
  const myLikes = useMyLikes();
  const liked = useMemo(() => new Set(myLikes.data ?? []), [myLikes.data]);

  // Mismo rango que el heatmap → misma query (react-query la comparte).
  const rangeDays = useMemo(() => activityRangeDays(), []);
  const activity = useChatActivity(showActivity ? profile.id : undefined, rangeDays);
  const messages = useMemo(() => {
    let n = 0;
    for (const v of activity.counts?.values() ?? []) n += v;
    return n;
  }, [activity.counts]);

  const c = counts.data;
  const { level, progress } = levelFrom(messages + (c?.posts ?? 0) * 10 + (c?.followers ?? 0) * 5);

  // Badges con ícono: rol (maletín), provincia (pin), admin (escudo).
  // El link del perfil va como badge más, al lado de la provincia (tocable).
  const chips: { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; url?: string }[] = [];
  if (profile.tech_stack?.[0]) chips.push({ label: profile.tech_stack[0], icon: 'briefcase-outline' });
  if (profile.province) chips.push({ label: profile.province, icon: 'location-outline' });
  if (profile.website) {
    const w = profile.website.trim();
    chips.push({
      label: w.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, ''),
      icon: 'link-outline',
      url: /^https?:\/\//i.test(w) ? w : `https://${w}`,
    });
  }
  if (profile.is_global_admin) chips.push({ label: 'Admin', icon: 'shield-checkmark-outline' });

  // Sin portada propia: la portada por defecto de la app (no la foto desenfocada).
  const heroBg = cover.url;
  const pad = softUI.screenPadding;
  const photoSize = (width - pad * 2 - spacing(1) * 2) / 3;
  const coverSource = heroBg ? { uri: heroBg } : DEFAULT_COVER;

  // ── Parallax de portada + barra fija ──────────────────────────────
  const fallbackY = useSharedValue(0);
  const scrollY = scrollYProp ?? fallbackY;
  const coverFull = insets.top + COVER_H;
  const barH = insets.top + spacing(2) + 42 + spacing(2);
  const collapseAt = coverFull - barH;
  const coverImgStyle = useAnimatedStyle(() => {
    const y = scrollY.value;
    return {
      transform:
        y < 0
          ? [{ translateY: y / 2 }, { scale: (coverFull - y) / coverFull }] // tirando: se estira
          : [{ translateY: Math.min(y, coverFull) * 0.5 }], // bajando: va más lento que el contenido
    };
  });
  const barStyle = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(0, scrollY.value) }] }));
  const barBgStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [collapseAt - 60, collapseAt], [0, 1], Extrapolation.CLAMP),
  }));
  const barTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [collapseAt, collapseAt + 50], [0, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(scrollY.value, [collapseAt, collapseAt + 50], [0.85, 1], Extrapolation.CLAMP) }],
  }));

  return (
    <View>
      {/* ── Portada (parallax) ───────────────────────────────── */}
      <View style={{ height: coverFull }}>
        {/* Recorte solo abajo: arriba puede crecer al estirar (tirando hacia abajo). */}
        <View style={{ position: 'absolute', top: -1000, left: 0, right: 0, bottom: 0, overflow: 'hidden' }} pointerEvents="none">
          <Animated.View style={[{ position: 'absolute', top: 1000, left: 0, right: 0, height: coverFull }, coverImgStyle]}>
            <Image source={coverSource} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
            <LinearGradient
              colors={[`${softUI.bgMain}59`, `${softUI.bgMain}00`, `${softUI.bgMain}B3`, softUI.bgMain]}
              locations={[0, 0.35, 0.8, 1]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      </View>

      {/* ── Identidad ────────────────────────────────────────── */}
      <View style={{ paddingHorizontal: pad, marginTop: -AVATAR_SIZE * 0.62 }}>
        <View style={styles.avatarFrame}>
          <Avatar name={profile.display_name} uri={avatarUrl} loading={avatarLoading} size={AVATAR_SIZE} radius={26} />
        </View>

        <View style={styles.nameRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={2}>{profile.display_name}</Text>
            {profile.username ? <Text style={styles.username}>@{profile.username}</Text> : null}
          </View>
          {actions ? <View style={styles.actions}>{actions}</View> : null}
        </View>

        <View style={styles.statsRow}>
          {/* Tocá para ver la lista */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${c?.following ?? 0} siguiendo. Ver lista`}
            onPress={() => router.push({ pathname: '/user/[id]/follows', params: { id: profile.id, tab: 'following' } })}
            hitSlop={6}
          >
            <Text style={styles.statText}>
              <Text style={styles.statValue}>{c ? compact(c.following) : '–'}</Text> Siguiendo
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${c?.followers ?? 0} seguidores. Ver lista`}
            onPress={() => router.push({ pathname: '/user/[id]/follows', params: { id: profile.id, tab: 'followers' } })}
            hitSlop={6}
          >
            <Text style={styles.statText}>
              <Text style={styles.statValue}>{c ? compact(c.followers) : '–'}</Text> Seguidores
            </Text>
          </Pressable>
          <Text style={styles.statText}>
            <Text style={styles.statValue}>{c ? compact(c.posts) : '–'}</Text> Posts
          </Text>
        </View>

        {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

        {chips.length ? (
          <View style={styles.chips}>
            {chips.map((ch) =>
              ch.url ? (
                <Pressable
                  key={ch.label}
                  accessibilityRole="link"
                  accessibilityLabel={`Abrir ${ch.label} en el navegador`}
                  onPress={() => void Linking.openURL(ch.url!)}
                  style={({ pressed }) => [styles.chip, { opacity: pressed ? 0.6 : 1, maxWidth: '100%' }]}
                >
                  <Ionicons name={ch.icon} size={13} color={softUI.textPrimary} />
                  <Text style={[styles.chipText, { color: softUI.textPrimary, flexShrink: 1 }]} numberOfLines={1}>
                    {ch.label}
                  </Text>
                </Pressable>
              ) : (
                <View key={ch.label} style={styles.chip}>
                  <Ionicons name={ch.icon} size={13} color={softUI.textSecondary} />
                  <Text style={styles.chipText} numberOfLines={1}>{ch.label}</Text>
                </View>
              )
            )}
          </View>
        ) : null}
      </View>

      {/* ── Pestañas ─────────────────────────────────────────── */}
      <View style={styles.tabs}>
        {TABS.map((t) => {
          const sel = tab === t.key;
          return (
            <Pressable
              key={t.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              onPress={() => setTab(t.key)}
              style={styles.tab}
            >
              <Text style={[styles.tabText, sel && styles.tabTextOn]}>{t.label}</Text>
              <View style={[styles.tabLine, sel && styles.tabLineOn]} />
            </Pressable>
          );
        })}
      </View>

      <View style={{ paddingHorizontal: pad, paddingTop: spacing(4), gap: spacing(5) }}>
        {/* Mismo ancho que las publicaciones (margen 16, no el padding 20 del perfil). */}
        {tab === 'posts' && postsHeader ? (
          <View style={{ marginHorizontal: spacing(4) - pad, gap: spacing(3) }}>{postsHeader}</View>
        ) : null}
        {tab === 'posts' ? (
          posts.isLoading ? null : timeline.length ? (
            <View style={{ marginHorizontal: -pad }}>
              {timeline.map((e, i) =>
                e.kind === 'post' ? (
                  <FeedItem key={e.post.id} post={e.post} liked={liked.has(e.post.id)} last={i === timeline.length - 1} />
                ) : (
                  <CommentFeedItem key={`c-${e.comment.id}`} item={e.comment} last={i === timeline.length - 1} />
                )
              )}
            </View>
          ) : (
            <Empty text="Todavía no publicó nada." />
          )
        ) : null}

        {tab === 'archivos' ? <ProfileFiles userId={profile.id} posts={posts.data ?? []} size={photoSize} /> : null}

        {tab === 'actividad' ? (
          <View style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.cardTitle}>Programador de nivel {level}</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.max(6, Math.round(progress * 100))}%` }]} />
            </View>
            {showActivity ? (
              <>
                <Text style={[styles.meta, { marginTop: spacing(3) }]}>
                  {activity.counts
                    ? activity.streak > 0
                      ? `${activity.streak} ${activity.streak === 1 ? 'día' : 'días'} de racha · ${compact(messages)} mensajes este año`
                      : `${compact(messages)} mensajes este año`
                    : 'Cargando actividad…'}
                </Text>
                <View style={{ marginTop: spacing(4) }}>
                  <ActivityHeatmap userId={profile.id} />
                </View>
              </>
            ) : (
              <Text style={[styles.meta, { marginTop: spacing(3) }]}>Esta persona oculta su actividad.</Text>
            )}
          </View>
        ) : null}

        {tab === 'info' ? (
          <>
            <View style={{ gap: 4 }}>
              {profile.show_presence && profile.last_seen_at ? (
                <Text style={styles.meta}>
                  Última vez {formatDistanceToNow(new Date(profile.last_seen_at), { addSuffix: true, locale: es })}
                </Text>
              ) : null}
              {profile.created_at ? (
                <Text style={styles.meta}>
                  En la comunidad desde {format(new Date(profile.created_at), 'MMMM yyyy', { locale: es })}
                </Text>
              ) : null}
            </View>
            {children}
          </>
        ) : null}
      </View>

      {/* ── Barra fija: botones siempre; al plegarse, la portada (no negro) + nombre ── */}
      <Animated.View style={[styles.stickyBar, { height: barH }, barStyle]} pointerEvents="box-none">
        <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, barBgStyle]} pointerEvents="none">
          {/* Mismo encuadre que tenía la portada en el punto de pliegue */}
          <Image
            source={coverSource}
            style={{ position: 'absolute', left: 0, right: 0, top: -collapseAt * 0.5, height: coverFull }}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: `${softUI.bgMain}59` }]} />
        </Animated.View>
        <View style={[styles.topBar, { top: insets.top + spacing(2) }]} pointerEvents="box-none">
          <View style={styles.topSide}>
            {topLeft}
            {/* Al plegarse aparece el avatar, a la derecha del @usuario */}
            <Animated.View style={barTitleStyle}>
              <Avatar name={profile.display_name} uri={avatarUrl} size={34} radius={11} />
            </Animated.View>
          </View>
          <View style={{ flex: 1 }} />
          <View style={[styles.topSide, { justifyContent: 'flex-end' }]}>{topRight}</View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  stickyBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 5,
  },
  topBar: {
    position: 'absolute',
    left: spacing(4),
    right: spacing(4),
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 2,
  },
  topSide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  glass: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: `${softUI.bgMain}80`,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: `${softUI.textPrimary}33`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFrame: {
    alignSelf: 'flex-start',
    padding: 4,
    borderRadius: 30,
    backgroundColor: softUI.bgMain,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    marginTop: spacing(3),
  },
  name: {
    fontFamily: fonts.bodyBold,
    fontSize: 22,
    letterSpacing: -0.3,
    color: softUI.textPrimary,
  },
  username: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    color: softUI.textSecondary,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(5),
    height: 40,
  },
  actionBtnSecondary: {
    backgroundColor: softUI.bgCardHover,
  },
  actionText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14.5,
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(5),
    marginTop: spacing(4),
  },
  statText: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    color: softUI.textSecondary,
  },
  statValue: {
    fontFamily: fonts.bodyBold,
    color: softUI.textPrimary,
  },
  bio: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: softUI.textPrimary,
    marginTop: spacing(4),
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(2),
    marginTop: spacing(3),
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(1.5),
  },
  chipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  tabs: {
    flexDirection: 'row',
    marginTop: spacing(6),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: softUI.dividerSoft,
    paddingHorizontal: spacing(2),
  },
  tab: {
    // Ancho según el texto ("Publicaciones" es largo) y el sobrante repartido.
    flexGrow: 1,
    flexShrink: 0,
    paddingHorizontal: spacing(2),
    alignItems: 'center',
    paddingTop: spacing(2),
  },
  tabText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 15,
    color: softUI.textSecondary,
    paddingBottom: spacing(3),
  },
  tabTextOn: {
    fontFamily: fonts.bodyBold,
    color: softUI.textPrimary,
  },
  tabLine: {
    height: 2,
    width: 44,
    borderRadius: 1,
    backgroundColor: 'transparent',
  },
  tabLineOn: {
    backgroundColor: softUI.textPrimary,
  },
  photo: {
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: softUI.bgCard,
  },
  empty: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: softUI.textSecondary,
    textAlign: 'center',
    paddingVertical: spacing(8),
  },
  card: {
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: softUI.borderSoft,
    padding: spacing(4),
  },
  cardTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 16.5,
    color: softUI.textPrimary,
  },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: softUI.bgCardHover,
    marginTop: spacing(4),
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: palette.verde,
  },
  meta: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
  },
});
