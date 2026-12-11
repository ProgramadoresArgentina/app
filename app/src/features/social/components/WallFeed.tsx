/**
 * Feed de posts del Muro, estilo "Activity": cada post es una entrada con
 * ícono de tipo a la izquierda (texto / foto / link), autor + acción + hora,
 * un hilo vertical bajo el avatar, el contenido, quiénes dieron me gusta,
 * acciones (me gusta · comentar · compartir), el último comentario y un
 * campo para comentar ahí mismo. Los posts con foto van resaltados en card.
 * Toggle Todos / Siguiendo en chips. Paginación: la dispara la pantalla.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { formatDistanceToNowStrict } from 'date-fns';
import { es } from 'date-fns/locale';

import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { useMediaUrl } from '@/lib/media';
import { avatarGradient, fonts, palette, softUI, spacing } from '@/theme';
import {
  sharePost,
  useMyLikes,
  type WallPost,
  type WallScope,
} from '@/features/social/hooks';
import { LinkifiedText, WallLinkPreview, extractLink } from './WallLinkPreview';
import { LikeButton } from './LikeButton';
import { Skeleton } from '@/components/Effects';
import { checkSeenVisibility, registerSeenTarget, useUnseenCounts } from '../seen';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

function shortTime(iso: string): string {
  return formatDistanceToNowStrict(new Date(iso), { locale: es })
    .replace(/ segundos?/, ' s')
    .replace(/ minutos?/, ' min')
    .replace(/ horas?/, ' h')
    .replace(/ días?/, ' d')
    .replace(/ meses?/, ' m')
    .replace(/ años?/, ' a');
}

function actionOf(post: WallPost): string {
  if (post.image_key) return 'compartió una foto';
  if (extractLink(post.body)) return 'compartió un link';
  return 'publicó';
}

function ActionPill({
  icon,
  label,
  active,
  onPress,
  accessibilityLabel,
}: {
  icon: IconName;
  label?: string;
  active?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.pill, active && styles.pillOn, { opacity: pressed ? 0.75 : 1 }]}
    >
      <Ionicons name={icon} size={15} color={active ? softUI.bgMain : softUI.textPrimary} />
      {label ? <Text style={[styles.pillText, active && { color: softUI.bgMain }]}>{label}</Text> : null}
    </Pressable>
  );
}

export function FeedItem({ post, liked }: { post: WallPost; liked: boolean }) {
  const router = useRouter();
  const image = useMediaUrl(post.image_key);
  const [imgLoaded, setImgLoaded] = useState(false);

  const link = post.image_key ? null : extractLink(post.body);
  const ratio = post.image_width && post.image_height ? post.image_height / post.image_width : 0.66;
  const likes = post.likes_count;
  const openPost = () => router.push({ pathname: '/wall/[id]', params: { id: post.id } });

  const firstLiker = post.likers[0];

  return (
    <View style={[styles.item, styles.itemHighlight]}>

      <View style={{ flex: 1 }}>
        {/* Autor + acción + hora */}
        <View style={styles.headRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ver perfil de ${post.author?.display_name ?? 'autor'}`}
            onPress={() => router.push(`/user/${post.author_id}`)}
          >
            <KeyAvatar name={post.author?.display_name ?? '?'} avatarKey={post.author?.avatar_key} size={30} />
          </Pressable>
          <Text style={styles.headText} numberOfLines={1}>
            <Text style={styles.headName}>{post.author?.display_name ?? 'Alguien'}</Text> {actionOf(post)}
          </Text>
          <Text style={styles.time}>{shortTime(post.created_at)}</Text>
        </View>

        {/* Hilo */}
        <View style={styles.thread}>
          <Pressable accessibilityRole="button" accessibilityLabel="Abrir post" onPress={openPost} style={{ gap: spacing(3) }}>
            {post.body ? <LinkifiedText text={post.body} style={styles.body} numberOfLines={6} /> : null}
            {post.image_key ? (
              <View style={[styles.image, { aspectRatio: 1 / Math.max(0.5, Math.min(1.25, ratio)) }]}>
                {!imgLoaded ? <Skeleton style={StyleSheet.absoluteFill} /> : null}
                {image.url ? (
                  <Image
                    source={{ uri: image.url }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    transition={150}
                    onLoad={() => setImgLoaded(true)}
                  />
                ) : null}
              </View>
            ) : null}
          </Pressable>
          {link ? <WallLinkPreview url={link} variant="list" /> : null}

          {/* Quiénes dieron me gusta */}
          {likes > 0 && firstLiker ? (
            <View style={styles.likersRow}>
              <View style={{ flexDirection: 'row' }}>
                {post.likers.slice(0, 3).map((u, i) => (
                  <View key={u.id} style={[styles.stackItem, { marginLeft: i === 0 ? 0 : -8, zIndex: 3 - i }]}>
                    <KeyAvatar name={u.display_name} avatarKey={u.avatar_key} size={20} />
                  </View>
                ))}
              </View>
              <Text style={styles.likersText} numberOfLines={1}>
                {'A '}
                <Text style={styles.headName}>{firstLiker.display_name.split(' ')[0]}</Text>
                {likes > 1 ? (
                  <>
                    {' y '}
                    <Text style={styles.headName}>{likes - 1} más</Text>
                  </>
                ) : null}
                {likes > 1 ? ' les gustó' : ' le gustó'}
              </Text>
            </View>
          ) : null}

          {/* Acciones */}
          <View style={styles.actions}>
            <LikeButton postId={post.id} liked={liked} count={likes} size="sm" />
            <ActionPill
              icon="chatbubble-outline"
              label={post.comments_count > 0 ? String(post.comments_count) : 'Comentar'}
              accessibilityLabel="Ver comentarios"
              onPress={openPost}
            />
            <View style={{ flex: 1 }} />
            <ActionPill icon="share-outline" accessibilityLabel="Compartir post" onPress={() => void sharePost(post)} />
          </View>

        </View>
      </View>
    </View>
  );
}

/** Registra el item para marcarlo "visto" cuando aparece en pantalla. */
function SeenTracker({ id, children }: { id: string; children: React.ReactNode }) {
  const ref = useRef<ViewInstance>(null);
  useEffect(() => {
    registerSeenTarget(id, ref.current);
    const t = setTimeout(() => checkSeenVisibility(true), 400);
    return () => {
      clearTimeout(t);
      registerSeenTarget(id, null);
    };
  }, [id]);
  return (
    <View ref={ref} collapsable={false}>
      {children}
    </View>
  );
}

/**
 * Título "Posts" + filtros Todos / Siguiendo con badges de no vistos.
 * Se usa dentro del feed y como barra fija (sticky) en el Muro.
 */
export function WallFeedHeader({
  scope,
  onScopeChange,
  followingIds,
  headerRef,
  sticky = false,
}: {
  scope: WallScope;
  onScopeChange: (s: WallScope) => void;
  followingIds?: string[];
  headerRef?: React.Ref<ViewInstance>;
  sticky?: boolean;
}) {
  const unseen = useUnseenCounts(followingIds);
  const tabs: { key: WallScope; label: string; count: number }[] = [
    { key: 'all', label: 'Todos', count: unseen.all },
    { key: 'following', label: 'Siguiendo', count: unseen.following },
  ];
  return (
    <View
      ref={headerRef}
      collapsable={false}
      style={[{ paddingHorizontal: spacing(4), gap: spacing(3), paddingBottom: spacing(2) }, sticky && styles.stickyHeader]}
    >
      <Text style={styles.sectionTitle}>Posts</Text>
      <View style={{ flexDirection: 'row', gap: spacing(2) }}>
        {tabs.map((tb) => {
          const sel = scope === tb.key;
          return (
            <Pressable
              key={tb.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: sel }}
              onPress={() => onScopeChange(tb.key)}
              style={[styles.tab, sel && styles.tabOn]}
            >
              {sel ? (
                <LinearGradient
                  colors={TAB_GRADIENT[tb.key]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
              <Text style={[styles.tabText, sel && styles.tabTextOn]}>{tb.label}</Text>
              {tb.count > 0 ? (
                <View style={styles.tabCount} accessibilityLabel={`${tb.count} posts sin ver`}>
                  <Text style={styles.tabCountText}>{tb.count > 99 ? '+99' : tb.count}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function WallFeed({
  posts,
  scope,
  onScopeChange,
  loading,
  loadingMore,
  followingCount,
  followingIds,
  headerRef,
}: {
  /** Ref al encabezado (para saber cuándo fijarlo arriba). */
  headerRef?: React.Ref<ViewInstance>;
  posts: WallPost[];
  scope: WallScope;
  onScopeChange: (s: WallScope) => void;
  loading: boolean;
  loadingMore: boolean;
  followingCount: number;
  /** IDs de la gente que seguís (para el badge de no vistos de Siguiendo). */
  followingIds?: string[];
}) {
  const myLikes = useMyLikes();
  const liked = new Set(myLikes.data ?? []);
  return (
    <View style={{ paddingTop: spacing(8) }}>
      <WallFeedHeader scope={scope} onScopeChange={onScopeChange} followingIds={followingIds} headerRef={headerRef} />

      {loading ? (
        <ActivityIndicator color={softUI.textPrimary} style={{ marginVertical: spacing(8) }} />
      ) : posts.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name={scope === 'following' ? 'people-outline' : 'chatbubbles-outline'} size={32} color={softUI.textSecondary} />
          <Text style={styles.emptyText}>
            {scope === 'following'
              ? followingCount === 0
                ? 'Todavía no seguís a nadie. Mirá "Todos" para descubrir gente y seguirla desde su perfil.'
                : 'La gente que seguís todavía no publicó nada.'
              : 'Todavía no hay posts. ¡Publicá el primero desde arriba!'}
          </Text>
          {scope === 'following' ? (
            <Pressable accessibilityRole="button" onPress={() => onScopeChange('all')} style={styles.emptyBtn}>
              <Text style={styles.emptyBtnText}>Ver todos</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        posts.map((p) => (
          <SeenTracker key={p.id} id={p.id}>
            <FeedItem post={p} liked={liked.has(p.id)} />
          </SeenTracker>
        ))
      )}

      {loadingMore ? <ActivityIndicator color={softUI.textSecondary} style={{ marginVertical: spacing(4) }} /> : null}
    </View>
  );
}

/** Seleccionado: degradé con los colores de los avatares (fijo, no el avatar de cada uno). */
const TAB_GRADIENT: Record<WallScope, readonly [string, string]> = {
  all: avatarGradient,
  following: [palette.avatarNaranja, palette.avatarAmarillo],
};

const styles = StyleSheet.create({
  stickyHeader: {
    paddingTop: spacing(3),
    backgroundColor: softUI.bgMain,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: softUI.borderSoft,
  },
  sectionTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 20,
    color: softUI.textPrimary,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: spacing(3.5),
    borderRadius: 10,
    backgroundColor: softUI.bgCard,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabOn: {
    overflow: 'hidden',
    borderColor: 'transparent',
  },
  tabText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textSecondary,
  },
  tabTextOn: {
    fontFamily: fonts.bodyBold,
    color: softUI.bgMain,
  },
  tabCount: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.blanco,
  },
  tabCountText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    color: softUI.bgMain,
  },
  item: {
    flexDirection: 'row',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(4),
  },
  itemHighlight: {
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
    marginHorizontal: spacing(2),
    marginBottom: spacing(2),
    paddingHorizontal: spacing(3),
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  headText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13.5,
    color: softUI.textSecondary,
  },
  headName: {
    fontFamily: fonts.bodyBold,
    color: softUI.textPrimary,
  },
  time: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: softUI.textSecondary,
  },
  thread: {
    marginLeft: 14, // centro del avatar (30/2 - 1)
    borderLeftWidth: 1.5,
    borderLeftColor: softUI.bgCardHover,
    paddingLeft: spacing(3) + 9,
    paddingTop: spacing(2),
    gap: spacing(3),
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14.5,
    lineHeight: 21,
    color: softUI.textPrimary,
  },
  image: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: softUI.bgCardHover,
  },
  likersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  likersText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  stackItem: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: softUI.bgMain,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: spacing(3),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.bgCardHover,
  },
  pillOn: {
    backgroundColor: softUI.accent,
  },
  pillText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textPrimary,
  },
  empty: {
    alignItems: 'center',
    gap: spacing(3),
    marginHorizontal: spacing(4),
    paddingVertical: spacing(8),
    paddingHorizontal: spacing(4),
    backgroundColor: softUI.bgCard,
    borderRadius: softUI.radiusCard,
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    color: softUI.textSecondary,
    textAlign: 'center',
  },
  emptyBtn: {
    backgroundColor: softUI.accent,
    borderRadius: softUI.radiusPill,
    paddingHorizontal: spacing(5),
    height: 40,
    justifyContent: 'center',
  },
  emptyBtnText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.bgMain,
  },
});
