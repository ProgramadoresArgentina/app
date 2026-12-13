/**
 * Detalle de un post del Muro.
 *   Header: volver · "Post" · "…" (editar / eliminar, si es tuyo o sos admin).
 *   Contenido: autor (@usuario · hace cuánto · editado), texto (editable en el
 *   lugar), preview del link, foto, quiénes dieron me gusta y acciones
 *   (me gusta · comentar · compartir).
 *   Comentarios abajo; composer fijo que sube con el teclado
 *   (react-native-keyboard-controller, igual que el chat).
 */
import { useCreateReport } from '@/features/community/hooks';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDistanceToNowStrict } from 'date-fns';
import { es } from 'date-fns/locale';

import { KeyAvatar } from '@/features/chat/components/KeyAvatar';
import { showToast } from '@/components/Toast';
import { Skeleton } from '@/components/Effects';
import {
  sharePost,
  useAddComment,
  useDeleteComment,
  useDeleteWallPost,
  useMyLikes,
  usePostComments,
  useMyCommentLikes,
  useToggleCommentLike,
  type WallComment,
  useUpdateWallPost,
  useWallPost,
} from '@/features/social/hooks';
import { LinkifiedText, WallLinkPreview, extractLink } from '@/features/social/components/WallLinkPreview';
import { ReactionBar } from '@/features/social/components/ReactionBar';
import { useReactions } from '@/features/social/discover';
import { MentionSuggestions, insertMention, useMentionQuery } from '@/features/social/components/Mentions';
import { ImageViewer } from '@/components/ImageViewer';
import { useMediaUrl } from '@/lib/media';
import { useSession } from '@/stores/session';
import { fonts, palette, softUI, spacing } from '@/theme';
import * as Haptics from 'expo-haptics';
import { ListSkeleton, PostDetailSkeleton } from '@/components/Skeletons';
import { ExpandFromOrigin, useCloseExpanded } from '@/components/ExpandFromOrigin';

function ago(iso: string): string {
  return formatDistanceToNowStrict(new Date(iso), { locale: es, addSuffix: true });
}

/**
 * Comentario estilo Instagram: avatar, nombre + tiempo, texto y "Responder"
 * / "N Me gusta" abajo; corazón a la derecha. Doble tap = me gusta.
 */
function CommentRow({
  comment: c,
  liked,
  likeCount,
  onLongPress,
  onDoubleTap,
  onToggleLike,
  onOpenAuthor,
  onReply,
  highlight = false,
}: {
  comment: WallComment;
  /** Venís de la notificación de este comentario: se ilumina ~2 s. */
  highlight?: boolean;
  liked: boolean;
  likeCount: number;
  onLongPress?: () => void;
  onDoubleTap: () => void;
  onToggleLike: () => void;
  onOpenAuthor: () => void;
  onReply: () => void;
}) {
  const lastTap = useRef(0);
  const glow = useSharedValue(0);
  useEffect(() => {
    if (!highlight) return;
    glow.value = withSequence(withTiming(1, { duration: 250 }), withDelay(1750, withTiming(0, { duration: 600 })));
  }, [highlight, glow]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));
  return (
    <Pressable
      onPress={() => {
        const now = Date.now();
        if (now - lastTap.current < 300) onDoubleTap();
        lastTap.current = now;
      }}
      onLongPress={onLongPress}
      accessibilityHint={onLongPress ? 'Doble toque para dar me gusta. Mantené presionado para eliminar' : 'Doble toque para dar me gusta'}
      style={styles.comment}
    >
      <Animated.View pointerEvents="none" style={[styles.commentGlow, glowStyle]} />
      <Pressable accessibilityRole="button" accessibilityLabel={`Ver perfil de ${c.author?.display_name ?? 'autor'}`} onPress={onOpenAuthor}>
        <KeyAvatar name={c.author?.display_name ?? '?'} avatarKey={c.author?.avatar_key} size={34} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.commentHead} numberOfLines={1}>
          <Text style={styles.metaStrong}>{c.author?.username ?? c.author?.display_name ?? 'alguien'}</Text>
          {'  '}
          <Text style={styles.commentTime}>{shortAgo(c.created_at)}</Text>
        </Text>
        <LinkifiedText text={c.body} style={styles.commentBody} />
        <View style={styles.commentActions}>
          {likeCount > 0 ? (
            <Text style={styles.commentAction}>
              {likeCount} {likeCount === 1 ? 'Me gusta' : 'Me gusta'}
            </Text>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`Responder a ${c.author?.display_name ?? 'este comentario'}`} onPress={onReply} hitSlop={6}>
            <Text style={styles.commentAction}>Responder</Text>
          </Pressable>
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={liked ? 'Quitar me gusta del comentario' : 'Me gusta el comentario'}
        accessibilityState={{ selected: liked }}
        onPress={onToggleLike}
        hitSlop={10}
        style={styles.commentHeart}
      >
        <Ionicons name={liked ? 'heart' : 'heart-outline'} size={15} color={liked ? palette.rojo : softUI.textSecondary} />
      </Pressable>
    </Pressable>
  );
}

/** "ahora", "5 min", "3 h", "2 d", "4 sem" — como Instagram. */
function shortAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'ahora';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  if (s < 604800) return `${Math.floor(s / 86400)} d`;
  return `${Math.floor(s / 604800)} sem`;
}

export default function WallPostDetail() {
  return (
    <ExpandFromOrigin bg={softUI.bgMain} fallbackHref="/(tabs)/chats">
      <WallPostDetailContent />
    </ExpandFromOrigin>
  );
}

function WallPostDetailContent() {
  const closeExpanded = useCloseExpanded();
  const { id, comment: focusCommentId, actor: focusActor, at: focusAt } = useLocalSearchParams<{
    id: string;
    comment?: string;
    actor?: string;
    at?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const me = useSession((s) => s.profile);

  const post = useWallPost(id);
  const comments = usePostComments(id);
  const postReactions = useReactions(id ? [id] : []);
  const myCommentLikes = useMyCommentLikes(id);
  const likedComments = new Set(myCommentLikes.data ?? []);
  const toggleCommentLike = useToggleCommentLike();
  const myLikes = useMyLikes();
  const addComment = useAddComment();
  const delComment = useDeleteComment();
  const delPost = useDeleteWallPost();
  const createReport = useCreateReport();
  const updatePost = useUpdateWallPost();

  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [viewerOpen, setViewerOpen] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const mention = useMentionQuery(text, cursor);
  const [editCursor, setEditCursor] = useState<number | null>(null);
  const editMention = useMentionQuery(draft, editCursor);
  const [imgLoaded, setImgLoaded] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Comentario al que llegaste desde una notificación: scroll + resaltado.
  const listY = useRef(0);
  const rowY = useRef<Record<string, number>>({});
  const scrolledTo = useRef(false);
  const focusId = (() => {
    const list = comments.data ?? [];
    if (focusCommentId && list.some((c) => c.id === focusCommentId)) return focusCommentId;
    if (!focusActor) return null;
    const at = focusAt ? new Date(focusAt).getTime() : Date.now();
    let best: { id: string; d: number } | null = null;
    for (const c of list) {
      if (c.author_id !== focusActor) continue;
      const d = Math.abs(new Date(c.created_at).getTime() - at);
      if (!best || d < best.d) best = { id: c.id, d };
    }
    return best?.id ?? null;
  })();
  const scrollToFocus = () => {
    if (!focusId || scrolledTo.current) return;
    const y = rowY.current[focusId];
    if (y === undefined) return;
    scrolledTo.current = true;
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, listY.current + y - 140), animated: true }), 350);
  };

  // El composer sube con el teclado: espaciador animado debajo.
  const { height } = useReanimatedKeyboardAnimation();
  const spacerStyle = useAnimatedStyle(() => ({ height: Math.max(-height.value, insets.bottom) }));

  const p = post.data;
  const image = useMediaUrl(p?.image_key);
  const link = p && !p.image_key ? extractLink(p.body) : null;
  const liked = !!p && (myLikes.data ?? []).includes(p.id);
  const isAuthor = !!p && !!me && p.author_id === me.id;
  const canDelete = isAuthor || !!me?.is_global_admin;

  const openMenu = () => {
    if (!p) return;
    const buttons: Parameters<typeof Alert.alert>[2] = [];
    if (isAuthor)
      buttons.push({
        text: 'Editar',
        onPress: () => {
          setDraft(p.body ?? '');
          setEditing(true);
        },
      });
    if (canDelete)
      buttons.push({
        text: 'Eliminar',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Eliminar post', '¿Eliminar este post? No se puede deshacer.', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Eliminar', style: 'destructive', onPress: () => delPost.mutate(p.id, { onSuccess: closeExpanded }) },
          ]),
      });
    if (!isAuthor) buttons.push({ text: 'Reportar', onPress: reportPost });
    buttons.push({ text: 'Cancelar', style: 'cancel' });
    Alert.alert('Post', undefined, buttons);
  };

  // Reporte a la cola de moderación (Android muestra hasta 3 botones por Alert).
  const reportPost = () => {
    if (!p) return;
    const send = (motivo: string) =>
      createReport.mutate(
        { target_user_id: p.author_id, reason: `Post del Muro /wall/${p.id}: ${motivo}` },
        {
          onSuccess: () => showToast({ title: 'Gracias por avisar', subtitle: 'Un moderador va a revisar el post', icon: 'shield-checkmark-outline' }),
          onError: (e) => Alert.alert('No se pudo reportar', e.message),
        }
      );
    Alert.alert('Reportar post', '¿Por qué lo reportás?', [
      { text: 'Spam o engaño', onPress: () => send('spam o engaño') },
      { text: 'Ofensivo o acoso', onPress: () => send('contenido ofensivo o acoso') },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const saveEdit = () => {
    if (!p) return;
    if (!draft.trim() && !p.image_key) {
      Alert.alert('El post no puede quedar vacío');
      return;
    }
    updatePost.mutate(
      { id: p.id, body: draft },
      {
        onSuccess: () => {
          setEditing(false);
          showToast({ title: 'Post editado', icon: 'checkmark' });
        },
        onError: (e) => Alert.alert('No se pudo editar', e.message),
      }
    );
  };

  const send = () => {
    const body = text.trim();
    if (!body || !p) return;
    addComment.mutate(
      { postId: p.id, body },
      {
        onSuccess: () => {
          setText('');
          setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250);
        },
        onError: (e) => Alert.alert('No se pudo comentar', e.message),
      }
    );
  };

  const confirmDeleteComment = (c: { id: string; post_id: string }) =>
    Alert.alert('Eliminar comentario', '¿Eliminar este comentario?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => delComment.mutate(c) },
    ]);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing(2) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={closeExpanded} style={styles.round}>
          <Ionicons name="arrow-back" size={21} color={softUI.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Post</Text>
        {p && !editing ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Opciones del post" onPress={openMenu} style={styles.round}>
            <Ionicons name="ellipsis-horizontal" size={20} color={softUI.textPrimary} />
          </Pressable>
        ) : null}
      </View>

      {post.isLoading ? (
        <PostDetailSkeleton />
      ) : !p ? (
        <Text style={styles.emptyText}>Este post ya no está disponible.</Text>
      ) : (
        <>
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{ paddingHorizontal: spacing(4), paddingTop: spacing(2), paddingBottom: spacing(6) }}
          >
            {/* Autor */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Ver perfil de ${p.author?.display_name ?? 'autor'}`}
              onPress={() => router.push(`/user/${p.author_id}`)}
              style={styles.authorRow}
            >
              <KeyAvatar name={p.author?.display_name ?? '?'} avatarKey={p.author?.avatar_key} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={styles.authorName} numberOfLines={1}>{p.author?.display_name ?? 'Alguien'}</Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {p.author?.username ? `@${p.author.username} · ` : ''}
                  {ago(p.created_at)}
                  {p.edited_at ? ' · editado' : ''}
                </Text>
              </View>
            </Pressable>

            {/* Texto (o edición en el lugar) */}
            {editing ? (
              <View style={styles.editBox}>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  multiline
                  autoFocus
                  maxLength={2000}
                  placeholder="Escribí tu post…"
                  placeholderTextColor={softUI.textSecondary}
                  selectionColor={softUI.textPrimary}
                  onSelectionChange={(e) => setEditCursor(e.nativeEvent.selection.end)}
                  style={styles.editInput}
                />
                {editMention ? (
                  <MentionSuggestions
                    query={editMention.query}
                    onPick={(c) => setDraft((d) => insertMention(d, editMention.start, editCursor, c.username))}
                  />
                ) : null}
                <View style={styles.editActions}>
                  <Pressable accessibilityRole="button" onPress={() => setEditing(false)} style={styles.editCancel}>
                    <Text style={styles.editCancelText}>Cancelar</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={saveEdit}
                    disabled={updatePost.isPending}
                    style={styles.editSave}
                  >
                    {updatePost.isPending ? (
                      <ActivityIndicator size="small" color={softUI.bgMain} />
                    ) : (
                      <Text style={styles.editSaveText}>Guardar</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : p.body ? (
              <LinkifiedText text={p.body} style={styles.body} />
            ) : null}

            {link && !editing ? (
              <View style={{ marginTop: spacing(3) }}>
                <WallLinkPreview url={link} variant="list" />
              </View>
            ) : null}

            {p.image_key ? (
              <Pressable
                accessibilityRole="imagebutton"
                accessibilityLabel="Ver imagen en grande"
                onPress={() => image.url && setViewerOpen(true)}
                style={[styles.image, { aspectRatio: p.image_width && p.image_height ? p.image_width / p.image_height : 1 }]}
              >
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
              </Pressable>
            ) : null}

            {/* Me gusta */}
            {p.likers.length > 0 ? (
              <View style={styles.likers}>
                <View style={{ flexDirection: 'row' }}>
                  {p.likers.slice(0, 3).map((u, i) => (
                    <View key={u.id} style={[styles.likerAvatar, { marginLeft: i ? -8 : 0 }]}>
                      <KeyAvatar name={u.display_name} avatarKey={u.avatar_key} size={22} />
                    </View>
                  ))}
                </View>
                <Text style={styles.meta} numberOfLines={1}>
                  A <Text style={styles.metaStrong}>{p.likers[0]!.display_name.split(' ')[0]}</Text>
                  {p.likes_count > 1 ? ` y ${p.likes_count - 1} más les gustó` : ' le gustó'}
                </Text>
              </View>
            ) : null}

            {/* Reacciones (❤️ incluido) + compartir (solo ícono) */}
            <View style={styles.actions}>
              <View style={{ flex: 1 }}>
                <ReactionBar
                  postId={p.id}
                  reactions={postReactions.data?.[p.id]}
                  liked={liked}
                  likesCount={p.likes_count}
                  trailing={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Compartir publicación"
                      onPress={() => void sharePost(p)}
                      hitSlop={6}
                      style={({ pressed }) => [styles.chip, styles.iconChip, { opacity: pressed ? 0.8 : 1 }]}
                    >
                      <Ionicons name="share-outline" size={18} color={softUI.textPrimary} />
                    </Pressable>
                  }
                />
              </View>
            </View>

            {/* Comentarios */}
            <View style={styles.commentsHeader}>
              <Text style={styles.commentsTitle}>Comentarios</Text>
              {comments.data?.length ? <Text style={styles.meta}>{comments.data.length}</Text> : null}
            </View>
            {comments.isLoading ? <ListSkeleton rows={3} avatar={36} /> : null}
            {comments.data && comments.data.length === 0 ? (
              <Text style={styles.meta}>Todavía no hay comentarios. Sé el primero.</Text>
            ) : null}
            <View
              style={{ gap: spacing(4) }}
              onLayout={(ev) => {
                listY.current = ev.nativeEvent.layout.y;
                scrollToFocus();
              }}
            >
              {(comments.data ?? []).map((c) => {
                const canDel = c.author_id === me?.id || isAuthor || !!me?.is_global_admin;
                const liked = likedComments.has(c.id);
                const likeCount = c.likes_count ?? 0;
                const toggle = (like: boolean) => {
                  if (like) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  toggleCommentLike.mutate({ commentId: c.id, postId: c.post_id, like });
                };
                return (
                  <View
                    key={c.id}
                    onLayout={(ev) => {
                      rowY.current[c.id] = ev.nativeEvent.layout.y;
                      if (c.id === focusId) scrollToFocus();
                    }}
                  >
                  <CommentRow
                    highlight={c.id === focusId}
                    comment={c}
                    liked={liked}
                    likeCount={likeCount}
                    onLongPress={canDel ? () => confirmDeleteComment(c) : undefined}
                    onDoubleTap={() => (liked ? undefined : toggle(true))}
                    onToggleLike={() => toggle(!liked)}
                    onOpenAuthor={() => router.push(`/user/${c.author_id}`)}
                    onReply={() => {
                      const u = c.author?.username;
                      if (u) setText((v) => (v.includes(`@${u}`) ? v : `@${u} ${v}`));
                      inputRef.current?.focus();
                    }}
                  />
                  </View>
                );
              })}
            </View>
          </ScrollView>

          {/* Composer: en el flujo, sube con el teclado */}
          {!editing ? (
            <View style={styles.composerWrap}>
              {mention ? (
                <View style={{ marginBottom: spacing(2) }}>
                  <MentionSuggestions
                    query={mention.query}
                    onPick={(c) => setText((v) => insertMention(v, mention.start, cursor, c.username))}
                  />
                </View>
              ) : null}
              <View style={styles.composer}>
                <TextInput
                  ref={inputRef}
                  value={text}
                  onChangeText={setText}
                  placeholder="Escribí un comentario… (@ para mencionar)"
                  placeholderTextColor={softUI.textSecondary}
                  selectionColor={softUI.textPrimary}
                  maxLength={1000}
                  multiline
                  onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 300)}
                  onSelectionChange={(e) => setCursor(e.nativeEvent.selection.end)}
                  style={styles.composerInput}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Enviar comentario"
                  onPress={send}
                  disabled={!text.trim() || addComment.isPending}
                  style={[styles.sendCircle, text.trim() ? styles.sendCircleOn : null]}
                >
                  {addComment.isPending ? (
                    <ActivityIndicator size="small" color={softUI.bgMain} />
                  ) : (
                    <Ionicons name="arrow-up" size={18} color={text.trim() ? softUI.bgMain : softUI.textSecondary} />
                  )}
                </Pressable>
              </View>
            </View>
          ) : null}
          <Animated.View style={spacerStyle} />
          <ImageViewer uris={image.url ? [image.url] : []} visible={viewerOpen} onClose={() => setViewerOpen(false)} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: softUI.bgMain,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(2),
  },
  round: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: softUI.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 19,
    color: softUI.textPrimary,
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textSecondary,
    textAlign: 'center',
    marginTop: spacing(10),
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    marginBottom: spacing(3),
  },
  authorName: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textPrimary,
  },
  meta: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: softUI.textSecondary,
  },
  metaStrong: {
    fontFamily: fonts.bodyBold,
    color: softUI.textPrimary,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 16.5,
    lineHeight: 25,
    color: softUI.textPrimary,
  },
  editBox: {
    backgroundColor: softUI.bgCard,
    borderRadius: 18,
    padding: spacing(3),
    gap: spacing(3),
  },
  editInput: {
    minHeight: 90,
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 23,
    color: softUI.textPrimary,
    textAlignVertical: 'top',
  },
  editActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing(2),
  },
  editCancel: {
    height: 36,
    paddingHorizontal: spacing(4),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.bgCardHover,
    justifyContent: 'center',
  },
  editCancelText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
    color: softUI.textPrimary,
  },
  editSave: {
    height: 36,
    minWidth: 88,
    paddingHorizontal: spacing(4),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editSaveText: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    color: softUI.bgMain,
  },
  image: {
    width: '100%',
    marginTop: spacing(3),
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: softUI.bgCard,
  },
  likers: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    marginTop: spacing(4),
  },
  likerAvatar: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: softUI.bgMain,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    marginTop: spacing(4),
    paddingBottom: spacing(4),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: softUI.dividerSoft,
  },
  iconChip: {
    width: 38,
    paddingHorizontal: 0,
    justifyContent: 'center',
  },
  commentGlow: {
    position: 'absolute',
    top: -spacing(2),
    bottom: -spacing(2),
    left: -spacing(3),
    right: -spacing(3),
    borderRadius: 16,
    backgroundColor: softUI.bgCardHover,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: spacing(3.5),
    borderRadius: softUI.radiusPill,
    backgroundColor: softUI.bgCard,
  },
  chipOn: {
    backgroundColor: softUI.accent,
  },
  chipText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 13.5,
    color: softUI.textPrimary,
  },
  commentsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    marginTop: spacing(4),
    marginBottom: spacing(3),
  },
  commentsTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: softUI.textPrimary,
  },
  comment: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(3),
  },
  commentHead: {
    fontFamily: fonts.body,
    fontSize: 13.5,
    color: softUI.textPrimary,
    marginBottom: 1,
  },
  commentTime: {
    fontFamily: fonts.body,
    color: softUI.textSecondary,
  },
  commentActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(4),
    marginTop: spacing(1.5),
  },
  commentAction: {
    fontFamily: fonts.bodyBold,
    fontSize: 12.5,
    color: softUI.textSecondary,
  },
  commentHeart: {
    paddingTop: spacing(4),
    paddingLeft: spacing(1),
  },
  commentBody: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 21,
    color: softUI.textPrimary,
  },
  composerWrap: {
    paddingHorizontal: spacing(4),
    paddingTop: spacing(2),
    paddingBottom: spacing(2),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: softUI.dividerSoft,
    backgroundColor: softUI.bgMain,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing(2),
    minHeight: 46,
    paddingLeft: spacing(4),
    paddingRight: 5,
    paddingVertical: 5,
    borderRadius: 23,
    backgroundColor: softUI.bgCard,
  },
  composerInput: {
    flex: 1,
    maxHeight: 110,
    fontFamily: fonts.body,
    fontSize: 15,
    color: softUI.textPrimary,
    paddingTop: 8,
    paddingBottom: 8,
  },
  sendCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: softUI.bgCardHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendCircleOn: {
    backgroundColor: softUI.accent,
  },
});
