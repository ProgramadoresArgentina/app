/**
 * Vista de perfil compartida (perfil propio en el tab Perfil y perfil público
 * en /user/[id]).
 *
 * Diseño: portada alta (cover_key; si no hay, la foto de perfil desenfocada)
 * que se funde con el fondo, con botones "glass" arriba; avatar cuadrado
 * redondeado con borde que pisa la portada; nombre y @usuario a la izquierda
 * y acciones a la derecha (círculo + pill); stats en línea; bio; pestañas
 * Posts / Fotos / Actividad / Info. `children` va al final de Info.
 *
 * Se renderiza full-bleed: la pantalla NO debe darle padding horizontal ni
 * superior (la portada maneja el safe area).
 */
import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDistanceToNow, format } from 'date-fns';
import { es } from 'date-fns/locale';

import { Avatar } from '@/components/ui';
import { ActivityHeatmap, activityRangeDays } from '@/components/ActivityHeatmap';
import { useChatActivity } from '@/features/community/useChatActivity';
import { useMyLikes, useProfileCounts, useUserWallPosts, type WallPost } from '@/features/social/hooks';
import { FeedItem } from '@/features/social/components/WallFeed';
import { useMediaUrl } from '@/lib/media';
import { avatarGradient, fonts, palette, softUI, spacing } from '@/theme';
import type { Profile } from '@/lib/types';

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

/** Botón circular de acción (ej. mensaje, editar), junto a la pill principal. */
export function ProfileIconButton({
  icon,
  accessibilityLabel,
  onPress,
  disabled,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.iconBtn, { opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}
    >
      <Ionicons name={icon} size={18} color={softUI.textPrimary} />
    </Pressable>
  );
}


function PhotoTile({ post, size }: { post: WallPost; size: number }) {
  const router = useRouter();
  const { url } = useMediaUrl(post.image_key);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Ver post con foto"
      onPress={() => router.push({ pathname: '/wall/[id]', params: { id: post.id } })}
      style={[styles.photo, { width: size, height: size }]}
    >
      {url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" /> : null}
    </Pressable>
  );
}

function Empty({ text }: { text: string }) {
  return <Text style={styles.empty}>{text}</Text>;
}

type Tab = 'posts' | 'fotos' | 'actividad' | 'info';
const TABS: { key: Tab; label: string }[] = [
  { key: 'posts', label: 'Posts' },
  { key: 'fotos', label: 'Fotos' },
  { key: 'actividad', label: 'Actividad' },
  { key: 'info', label: 'Info' },
];

/** Link de portfolio: se muestra limpio (sin protocolo) y abre el browser. */
function WebsiteLink({ website }: { website: string }) {
  const display = website.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const url = /^https?:\/\//i.test(website) ? website : `https://${website}`;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Abrir ${display} en el navegador`}
      onPress={() => void Linking.openURL(url)}
      style={({ pressed }) => [styles.linkPill, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name="link-outline" size={14} color={softUI.textPrimary} />
      <Text style={styles.linkText} numberOfLines={1}>
        {display}
      </Text>
    </Pressable>
  );
}

export function ProfileView({
  profile,
  avatarUrl,
  avatarLoading = false,
  topLeft,
  topRight,
  actions,
  postsHeader,
  children,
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
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const showActivity = profile.show_presence !== false;
  const [tab, setTab] = useState<Tab>('posts');

  const cover = useMediaUrl(profile.cover_key);
  const counts = useProfileCounts(profile.id);
  const posts = useUserWallPosts(profile.id);
  const myLikes = useMyLikes();
  const liked = useMemo(() => new Set(myLikes.data ?? []), [myLikes.data]);
  const photos = useMemo(() => (posts.data ?? []).filter((p) => p.image_key), [posts.data]);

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

  const chips: string[] = [];
  if (profile.tech_stack?.[0]) chips.push(profile.tech_stack[0]);
  if (profile.province) chips.push(profile.province);
  if (profile.is_global_admin) chips.push('Admin');

  // Sin portada propia: la portada por defecto de la app (no la foto desenfocada).
  const heroBg = cover.url;
  const pad = softUI.screenPadding;
  const photoSize = (width - pad * 2 - spacing(1) * 2) / 3;

  return (
    <View>
      {/* ── Portada ──────────────────────────────────────────── */}
      <View style={{ height: insets.top + COVER_H }}>
        {heroBg ? (
          <Image
            source={{ uri: heroBg }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            blurRadius={cover.url ? 0 : 40}
            cachePolicy="memory-disk"
          />
        ) : (
          <Image source={DEFAULT_COVER} style={StyleSheet.absoluteFill} contentFit="cover" />
        )}
        <LinearGradient
          colors={[`${softUI.bgMain}59`, `${softUI.bgMain}00`, `${softUI.bgMain}B3`, softUI.bgMain]}
          locations={[0, 0.35, 0.8, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={[styles.topBar, { top: insets.top + spacing(2) }]}>
          <View style={styles.topSide}>{topLeft}</View>
          <View style={{ flex: 1 }} />
          <View style={[styles.topSide, { justifyContent: 'flex-end' }]}>{topRight}</View>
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
          <Text style={styles.statText}>
            <Text style={styles.statValue}>{c ? compact(c.following) : '–'}</Text> Siguiendo
          </Text>
          <Text style={styles.statText}>
            <Text style={styles.statValue}>{c ? compact(c.followers) : '–'}</Text> Seguidores
          </Text>
          <Text style={styles.statText}>
            <Text style={styles.statValue}>{c ? compact(c.posts) : '–'}</Text> Posts
          </Text>
        </View>

        {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

        {chips.length ? (
          <View style={styles.chips}>
            {chips.map((label) => (
              <View key={label} style={styles.chip}>
                <Text style={styles.chipText} numberOfLines={1}>{label}</Text>
              </View>
            ))}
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
        {tab === 'posts' && postsHeader ? postsHeader : null}
        {tab === 'posts' ? (
          posts.isLoading ? null : (posts.data ?? []).length ? (
            <View style={{ marginHorizontal: -pad }}>
              {(posts.data ?? []).map((p) => (
                <View key={p.id}>
                  <FeedItem post={p} liked={liked.has(p.id)} />
                </View>
              ))}
            </View>
          ) : (
            <Empty text="Todavía no publicó nada." />
          )
        ) : null}

        {tab === 'fotos' ? (
          photos.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1) }}>
              {photos.map((p) => (
                <PhotoTile key={p.id} post={p} size={photoSize} />
              ))}
            </View>
          ) : (
            <Empty text="Sin fotos todavía." />
          )
        ) : null}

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
            {profile.website ? <WebsiteLink website={profile.website} /> : null}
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
    </View>
  );
}

const styles = StyleSheet.create({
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
    flex: 1,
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
  linkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: softUI.bgCardHover,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(1.5),
    maxWidth: '100%',
  },
  linkText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textPrimary,
  },
  meta: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
  },
});
