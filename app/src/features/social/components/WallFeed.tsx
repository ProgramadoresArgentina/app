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
import { Ionicons } from '@expo/vector-icons';
import { formatDistanceToNowStrict } from 'date-fns';
import { es } from 'date-fns/locale';

import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { useMediaUrl } from '@/lib/media';
import { fonts, palette, softUI, spacing } from '@/theme';
import {
  useCommentActivity,
  useMyLikes,
  type CommentActivity,
  type WallPost,
  type WallScope,
} from '@/features/social/hooks';
import { LinkifiedText, WallLinkPreview, extractLink } from './WallLinkPreview';
import { PeopleToFollow } from './PeopleToFollow';
import { ReactionBar } from './ReactionBar';
import { PostCardSkeleton } from '@/components/Skeletons';
import { useReactions, type PostReactions } from '@/features/social/discover';
import { Skeleton } from '@/components/Effects';
import { checkSeenVisibility, registerSeenTarget, useUnseenCounts } from '../seen';
import { openFrom } from '@/lib/expandTransition';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Avatar del autor; la línea del hilo pasa por su centro. */
const AVATAR = 40;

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

export function FeedItem({
  post,
  liked,
  reactions,
  last = false,
}: {
  post: WallPost;
  liked: boolean;
  reactions?: PostReactions;
  /** Último del hilo: la línea no sigue hacia abajo. */
  last?: boolean;
}) {
  const router = useRouter();
  const image = useMediaUrl(post.image_key);
  const [imgLoaded, setImgLoaded] = useState(false);

  const link = post.image_key ? null : extractLink(post.body);
  const ratio = post.image_width && post.image_height ? post.image_height / post.image_width : 0.66;
  const likes = post.likes_count;
  const rootRef = useRef<ViewInstance>(null);
  const avatarRef = useRef<ViewInstance>(null);
  // Se abren creciendo desde lo que tocaste (ExpandFromOrigin).
  const openPost = () =>
    openFrom(rootRef.current, softUI.bgCard, () => router.push({ pathname: '/wall/[id]', params: { id: post.id } }), 0);
  const openAuthor = () => openFrom(avatarRef.current, softUI.bgCard, () => router.push(`/user/${post.author_id}`), 15);

  const firstLiker = post.likers[0];

  return (
    <View ref={rootRef} collapsable={false} style={styles.item}>

      <View style={{ flex: 1 }}>
        {/* Autor + acción + hora */}
        <View style={styles.headRow}>
          <Pressable
            ref={avatarRef}
            accessibilityRole="button"
            accessibilityLabel={`Ver perfil de ${post.author?.display_name ?? 'autor'}`}
            onPress={openAuthor}
          >
            <KeyAvatar name={post.author?.display_name ?? '?'} avatarKey={post.author?.avatar_key} size={AVATAR} />
          </Pressable>
          <Text style={styles.headText} numberOfLines={1}>
            <Text style={styles.headName}>{post.author?.display_name ?? 'Alguien'}</Text> {actionOf(post)}
          </Text>
          <Text style={styles.time}>{shortTime(post.created_at)}</Text>
        </View>

        {/* Hilo */}
        <View style={[styles.thread, last && styles.threadLast]}>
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
                    <KeyAvatar name={u.display_name} avatarKey={u.avatar_key} size={22} />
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

          {/* Reacciones (❤️ incluido) + comentarios */}
          <View style={{ marginTop: spacing(1.5) }}>
          <ReactionBar
            postId={post.id}
            reactions={reactions}
            liked={liked}
            likesCount={likes}
            trailing={
              <ActionPill
                icon="chatbubble-outline"
                label={post.comments_count > 0 ? String(post.comments_count) : 'Comentar'}
                accessibilityLabel="Ver comentarios"
                onPress={openPost}
              />
            }
          />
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
  onToTop,
}: {
  scope: WallScope;
  onScopeChange: (s: WallScope) => void;
  followingIds?: string[];
  headerRef?: React.Ref<ViewInstance>;
  sticky?: boolean;
  /** Barra fija: botón "Volver" (arriba de todo) al lado del título. */
  onToTop?: () => void;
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
      <View style={styles.titleRow}>
        <Text style={styles.sectionTitle}>Publicaciones</Text>
        {onToTop ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver arriba"
            onPress={onToTop}
            hitSlop={8}
            style={({ pressed }) => [styles.toTop, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Ionicons name="arrow-up" size={14} color={softUI.textPrimary} />
            <Text style={styles.toTopText}>Volver</Text>
          </Pressable>
        ) : null}
      </View>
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
              <Text style={[styles.tabText, sel && styles.tabTextOn]}>{tb.label}</Text>
              {tb.count > 0 ? (
                <View style={[styles.tabCount, sel && styles.tabCountOn]} accessibilityLabel={`${tb.count} publicaciones sin ver`}>
                  <Text style={[styles.tabCountText, sel && { color: palette.blanco }]}>{tb.count > 99 ? '+99' : tb.count}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Comentario en la línea de tiempo, con la misma estructura que un post:
 * arriba la publicación original (autor + texto + foto), y colgando del
 * mismo hilo, quien comentó y su comentario. Tocar → abre la publicación.
 */
export function CommentFeedItem({ item, last = false }: { item: CommentActivity; last?: boolean }) {
  const router = useRouter();
  const rootRef = useRef<ViewInstance>(null);
  const post = item.post!;
  const image = useMediaUrl(post.image_key);
  const openPost = () =>
    openFrom(rootRef.current, softUI.bgCard, () => router.push({ pathname: '/wall/[id]', params: { id: post.id } }), 0);
  const openUser = (uid: string) => router.push(`/user/${uid}`);
  return (
    <View ref={rootRef} collapsable={false} style={styles.item}>
      <View style={{ flex: 1 }}>
      {/* Publicación original */}
      <View style={styles.headRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Ver perfil de ${post.author?.display_name ?? 'autor'}`} onPress={() => openUser(post.author_id)}>
          <KeyAvatar name={post.author?.display_name ?? '?'} avatarKey={post.author?.avatar_key} size={AVATAR} />
        </Pressable>
        <Text style={styles.headText} numberOfLines={1}>
          <Text style={styles.headName}>{post.author?.display_name ?? 'Alguien'}</Text> publicó
        </Text>
        <Text style={styles.time}>{shortTime(post.created_at)}</Text>
      </View>
      <View style={[styles.thread, { paddingBottom: spacing(4) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Abrir publicación" onPress={openPost} style={{ gap: spacing(3) }}>
          {post.body ? <LinkifiedText text={post.body} style={styles.body} numberOfLines={4} /> : null}
          {post.image_key ? (
            <View style={[styles.image, { aspectRatio: 1.6 }]}>
              {image.url ? (
                <Image source={{ uri: image.url }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
              ) : (
                <Skeleton style={StyleSheet.absoluteFill} />
              )}
            </View>
          ) : null}
        </Pressable>
      </View>

      {/* Comentario (respuesta en el hilo) */}
      <View style={styles.headRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Ver perfil de ${item.author?.display_name ?? 'autor'}`} onPress={() => openUser(item.author_id)}>
          <KeyAvatar name={item.author?.display_name ?? '?'} avatarKey={item.author?.avatar_key} size={AVATAR} />
        </Pressable>
        <Text style={styles.headText} numberOfLines={1}>
          <Text style={styles.headName}>{item.author?.display_name ?? 'Alguien'}</Text> comentó
        </Text>
        <Text style={styles.time}>{shortTime(item.created_at)}</Text>
      </View>
      <View style={[styles.thread, last && styles.threadLast]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Ver comentario" onPress={openPost} style={{ gap: spacing(3) }}>
          <LinkifiedText text={item.body} style={styles.body} numberOfLines={5} />
          <View style={styles.seeThread}>
            <Ionicons name="chatbubble-outline" size={15} color={softUI.textSecondary} />
            <Text style={styles.seeThreadText}>Ver conversación</Text>
          </View>
        </Pressable>
      </View>
      </View>
    </View>
  );
}

/** Une publicaciones y comentarios por fecha (más nuevo primero). */
export type TimelineEntry = { kind: 'post'; at: string; post: WallPost } | { kind: 'comment'; at: string; comment: CommentActivity };
export function mergeTimeline(posts: WallPost[], comments: CommentActivity[] | undefined, bounded = true): TimelineEntry[] {
  // Solo comentarios dentro del rango ya cargado de posts (si no, se amontonan al final).
  const oldest = bounded && posts.length ? posts[posts.length - 1]!.created_at : '';
  const entries: TimelineEntry[] = posts.map((p) => ({ kind: 'post', at: p.created_at, post: p }));
  for (const c of comments ?? []) if (c.created_at >= oldest) entries.push({ kind: 'comment', at: c.created_at, comment: c });
  return entries.sort((a, b) => b.at.localeCompare(a.at));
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
  const reactions = useReactions(posts.map((p) => p.id));
  const comments = useCommentActivity({ scope });
  const timeline = mergeTimeline(posts, comments.data);
  return (
    <View style={{ paddingTop: spacing(8) }}>
      <WallFeedHeader scope={scope} onScopeChange={onScopeChange} followingIds={followingIds} headerRef={headerRef} />

      {loading ? (
        <View style={{ gap: spacing(2), marginTop: spacing(2) }}>
          <PostCardSkeleton image />
          <PostCardSkeleton />
          <PostCardSkeleton />
        </View>
      ) : posts.length === 0 ? (
        <>
        <View style={styles.empty}>
          <Ionicons name={scope === 'following' ? 'people-outline' : 'chatbubbles-outline'} size={32} color={softUI.textSecondary} />
          <Text style={styles.emptyText}>
            {scope === 'following'
              ? followingCount === 0
                ? 'Todavía no seguís a nadie. Seguí a gente de la comunidad y vas a ver acá lo que publica.'
                : 'La gente que seguís todavía no publicó nada.'
              : 'Todavía no hay publicaciones. ¡Publicá la primera desde arriba!'}
          </Text>
          {scope === 'following' ? (
            <Pressable accessibilityRole="button" onPress={() => onScopeChange('all')} style={styles.emptyBtn}>
              <Text style={styles.emptyBtnText}>Ver todos</Text>
            </Pressable>
          ) : null}
        </View>
        {/* Sin nadie a quien seguir todavía: sugerencias acá mismo. */}
        {scope === 'following' ? <PeopleToFollow title="Empezá siguiendo a…" /> : null}
        </>
      ) : (
        // Aire entre los filtros y la primera publicación.
        <View style={{ paddingTop: spacing(5) }}>
        {timeline.map((e, i) => (
          <React.Fragment key={e.kind === 'post' ? e.post.id : `c-${e.comment.id}`}>
            {e.kind === 'post' ? (
              <SeenTracker id={e.post.id}>
                <FeedItem
                  post={e.post}
                  liked={liked.has(e.post.id)}
                  reactions={reactions.data?.[e.post.id]}
                  last={i === timeline.length - 1 || i === 2}
                />
              </SeenTracker>
            ) : (
              <CommentFeedItem item={e.comment} last={i === timeline.length - 1 || i === 2} />
            )}
            {/* Sugerencias entre publicaciones (después de la 3ª). */}
            {i === 2 ? <PeopleToFollow /> : null}
          </React.Fragment>
        ))}
        </View>
      )}

      {loadingMore ? <ActivityIndicator color={softUI.textSecondary} style={{ marginVertical: spacing(4) }} /> : null}
    </View>
  );
}


const styles = StyleSheet.create({
  seeThread: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  seeThreadText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textSecondary,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: spacing(3),
    borderRadius: 15,
    backgroundColor: softUI.bgCardHover,
  },
  toTopText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    color: softUI.textPrimary,
  },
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
  // Seleccionado: fondo blanco, letra negra.
  tabOn: {
    backgroundColor: palette.blanco,
    borderColor: 'transparent',
  },
  tabText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textSecondary,
  },
  tabTextOn: {
    fontFamily: fonts.bodyBold,
    color: palette.pozo,
  },
  tabCountOn: {
    backgroundColor: palette.pozo,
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
  // Sin fondo: las publicaciones forman un hilo. La línea de cada una baja
  // desde su avatar hasta el borde inferior y empalma con el avatar de la
  // siguiente (sin espacio vertical entre items). Margen 16, como
  // "Nueva publicación" y las tabs.
  item: {
    flexDirection: 'row',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    zIndex: 1, // el avatar queda por encima de la línea del hilo
  },
  headText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textSecondary,
  },
  headName: {
    fontFamily: fonts.bodyBold,
    color: softUI.textPrimary,
  },
  time: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
  },
  thread: {
    marginLeft: AVATAR / 2 - 1, // centro del avatar
    borderLeftWidth: 2,
    borderLeftColor: softUI.bgCardHover,
    // El contenido arranca alineado con el nombre (avatar + gap).
    paddingLeft: AVATAR + spacing(3) - (AVATAR / 2 - 1) - 2,
    // El texto arranca pegado al nombre (sube por debajo de la fila del avatar).
    marginTop: -spacing(3),
    paddingTop: 0,
    paddingBottom: spacing(6),
    gap: spacing(3),
  },
  threadLast: {
    borderLeftColor: 'transparent',
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 23,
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
    marginTop: spacing(2),
  },
  likersText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13.5,
    color: softUI.textSecondary,
  },
  stackItem: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: softUI.bgMain,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: spacing(3),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.bgCardHover,
  },
  pillOn: {
    backgroundColor: softUI.accent,
  },
  pillText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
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
