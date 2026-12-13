/**
 * Social: seguir usuarios, contadores del perfil y posts del Muro.
 *
 * Las imágenes (posts del muro y portada del perfil) se suben con el scope
 * 'avatar' de get-upload-url → avatars/{uid}/{uuid}.jpg, que get-media-url
 * entrega a cualquier autenticado (la visibilidad que queremos).
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as FileSystem from 'expo-file-system/legacy';
import { Share } from 'react-native';

import { supabase } from '@/lib/supabase';
import { compressImage, getUploadUrl } from '@/lib/media';
import { useSession } from '@/stores/session';
import { showToast } from '@/components/Toast';
import type { Profile } from '@/lib/types';

export type WallAuthor = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key'>;

export interface WallComment {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author: WallAuthor | null;
  /** Me gusta del comentario (columna con contador; 0 si no está). */
  likes_count?: number;
}

export interface WallPost {
  id: string;
  author_id: string;
  body: string | null;
  image_key: string | null;
  image_width: number | null;
  image_height: number | null;
  created_at: string;
  edited_at?: string | null;
  author: WallAuthor | null;
  likes_count: number;
  comments_count: number;
  /** Hasta 3 personas que le dieron me gusta (más recientes primero). */
  likers: WallAuthor[];
  /** Último comentario (para mostrarlo en el feed). */
  latest_comment: WallComment | null;
}

export type WallScope = 'following' | 'all';

const PAGE = 24;
const AUTHOR = 'id, username, display_name, avatar_key';
const POST_COLUMNS =
  `id, author_id, body, image_key, image_width, image_height, created_at, edited_at, author:profiles!wall_posts_author_id_fkey(${AUTHOR}), ` +
  `likes_count:wall_likes(count), comments_count:wall_comments(count), ` +
  `likers:wall_likes(created_at, user:profiles(${AUTHOR})), ` +
  `latest_comment:wall_comments(id, post_id, author_id, body, created_at, author:profiles!wall_comments_author_id_fkey(${AUTHOR}))`;

type Row = Record<string, unknown>;

/** PostgREST devuelve counts y embeds como arrays: los aplanamos. */
function toPost(r: Row): WallPost {
  const count = (v: unknown) => Number((Array.isArray(v) ? (v[0] as Row | undefined)?.count : 0) ?? 0);
  const likers = ((r.likers as Row[] | null) ?? [])
    .map((l) => l.user as WallAuthor | null)
    .filter((u): u is WallAuthor => !!u);
  const latest = ((r.latest_comment as WallComment[] | null) ?? [])[0] ?? null;
  return {
    ...(r as unknown as WallPost),
    likes_count: count(r.likes_count),
    comments_count: count(r.comments_count),
    likers,
    latest_comment: latest,
  };
}

/** Limita/ordena los embeds del post (3 likers recientes, último comentario). */
function withEmbedLimits<T extends {
  order: (c: string, o: { ascending: boolean; referencedTable: string }) => T;
  limit: (n: number, o: { referencedTable: string }) => T;
}>(q: T): T {
  return q
    .order('created_at', { ascending: false, referencedTable: 'likers' })
    .limit(3, { referencedTable: 'likers' })
    .order('created_at', { ascending: false, referencedTable: 'latest_comment' })
    .limit(1, { referencedTable: 'latest_comment' });
}

function myId(): string | undefined {
  return useSession.getState().session?.user.id;
}

// ── Seguir ─────────────────────────────────────────────────────────

/** IDs de la gente que sigo. */
export function useFollowingIds() {
  const me = useSession((s) => s.session?.user.id);
  return useQuery({
    queryKey: ['follows', 'following', me],
    enabled: !!me,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.from('follows').select('followee_id').eq('follower_id', me as string);
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => r.followee_id as string);
    },
    staleTime: 60_000,
  });
}

export function useIsFollowing(userId: string | undefined) {
  const ids = useFollowingIds();
  return { isFollowing: !!userId && (ids.data ?? []).includes(userId), isLoading: ids.isLoading };
}

export function useToggleFollow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, follow }: { userId: string; follow: boolean }) => {
      const me = myId();
      if (!me) throw new Error('No hay sesión activa');
      const { error } = follow
        ? await supabase.from('follows').insert({ follower_id: me, followee_id: userId })
        : await supabase.from('follows').delete().match({ follower_id: me, followee_id: userId });
      if (error && error.code !== '23505') throw new Error(error.message);
      // Para el aviso: nombre y avatar de la persona.
      const { data } = await supabase.from('profiles').select('display_name, avatar_key').eq('id', userId).maybeSingle();
      return data as { display_name: string; avatar_key: string | null } | null;
    },
    onSuccess: (who, { follow }) => {
      const name = who?.display_name ?? 'esta persona';
      showToast(
        follow
          ? { title: `Ahora seguís a ${name}`, subtitle: 'Vas a ver sus publicaciones en tu Muro.', avatarKey: who?.avatar_key, avatarName: name }
          : { title: `Dejaste de seguir a ${name}`, subtitle: 'Ya no vas a ver sus publicaciones en Siguiendo.', icon: 'person-remove-outline' }
      );
    },
    // Optimista: el botón cambia al toque.
    onMutate: async ({ userId, follow }) => {
      const key = ['follows', 'following', myId()];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<string[]>(key);
      qc.setQueryData<string[]>(key, (old = []) =>
        follow ? [...new Set([...old, userId])] : old.filter((id) => id !== userId)
      );
      return { prev, key };
    },
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData(ctx.key, ctx.prev);
    },
    onSettled: (_d, _e, { userId }) => {
      void qc.invalidateQueries({ queryKey: ['follows'] });
      void qc.invalidateQueries({ queryKey: ['profile_counts', userId] });
      void qc.invalidateQueries({ queryKey: ['profile_counts', myId()] });
      void qc.invalidateQueries({ queryKey: ['wall'] });
    },
  });
}

export interface ProfileCounts {
  posts: number;
  followers: number;
  following: number;
}

export interface FollowListUser {
  id: string;
  username: string;
  display_name: string;
  avatar_key: string | null;
  tech_stack: string[] | null;
  province: string | null;
}

const FOLLOW_PAGE = 30;

/** Seguidores o seguidos de un usuario, de a 30 (scroll infinito), más recientes primero. */
export function useFollowList(userId: string | undefined, type: 'followers' | 'following') {
  return useInfiniteQuery({
    queryKey: ['follows', 'list', type, userId],
    enabled: !!userId,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<FollowListUser[]> => {
      const cols = 'id, username, display_name, avatar_key, tech_stack, province';
      const q =
        type === 'followers'
          ? supabase.from('follows').select(`created_at, user:profiles!follows_follower_id_fkey(${cols})`).eq('followee_id', userId as string)
          : supabase.from('follows').select(`created_at, user:profiles!follows_followee_id_fkey(${cols})`).eq('follower_id', userId as string);
      const { data, error } = await q.order('created_at', { ascending: false }).range(pageParam, pageParam + FOLLOW_PAGE - 1);
      if (error) throw new Error(error.message);
      return ((data ?? []) as unknown as { user: FollowListUser | null }[]).map((r) => r.user).filter((u): u is FollowListUser => !!u);
    },
    getNextPageParam: (last, all) => (last.length === FOLLOW_PAGE ? all.length * FOLLOW_PAGE : undefined),
    staleTime: 30_000,
  });
}

export function useProfileCounts(userId: string | undefined) {
  return useQuery({
    queryKey: ['profile_counts', userId],
    enabled: !!userId,
    queryFn: async (): Promise<ProfileCounts> => {
      const { data, error } = await supabase.rpc('profile_counts', { p_user: userId });
      if (error) throw new Error(error.message);
      const row = (Array.isArray(data) ? data[0] : data) as Record<string, number | string> | undefined;
      return {
        posts: Number(row?.posts ?? 0),
        followers: Number(row?.followers ?? 0),
        following: Number(row?.following ?? 0),
      };
    },
    staleTime: 30_000,
  });
}

// ── Muro ───────────────────────────────────────────────────────────

/**
 * Últimos posts. 'following' = gente que sigo + los míos; 'all' = toda la
 * comunidad. Infinite scroll por páginas de 24.
 */
export function useWallPosts(scope: WallScope) {
  const me = useSession((s) => s.session?.user.id);
  const following = useFollowingIds();
  const authorIds = scope === 'following' && me ? [me, ...(following.data ?? [])] : null;

  return useInfiniteQuery({
    queryKey: ['wall', scope, authorIds?.slice().sort().join(',') ?? 'all'],
    enabled: !!me && (scope === 'all' || following.isSuccess),
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<{ items: WallPost[]; page: number }> => {
      let q = withEmbedLimits(
        supabase
          .from('wall_posts')
          .select(POST_COLUMNS)
          .order('created_at', { ascending: false })
          .range(pageParam * PAGE, (pageParam + 1) * PAGE - 1)
      );
      if (authorIds) q = q.in('author_id', authorIds);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return { items: ((data ?? []) as unknown as Row[]).map(toPost), page: pageParam };
    },
    getNextPageParam: (last) => (last.items.length === PAGE ? last.page + 1 : undefined),
    staleTime: 30_000,
  });
}

/** Comentario mostrado en la línea de tiempo: el comentario + la publicación a la que responde. */
export interface CommentActivity {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author: WallAuthor | null;
  post: {
    id: string;
    author_id: string;
    body: string | null;
    image_key: string | null;
    created_at: string;
    author: WallAuthor | null;
  } | null;
}

/**
 * Comentarios recientes para la línea de tiempo (Muro y perfil).
 * - userId: los comentarios de esa persona (perfil).
 * - scope: 'following' = de la gente que seguís + los tuyos; 'all' = todos.
 * No incluye comentarios en tus propias publicaciones hechos por vos.
 */
export function useCommentActivity(opts: { userId?: string; scope?: WallScope }) {
  const me = useSession((s) => s.session?.user.id);
  const following = useFollowingIds();
  const authorIds = opts.userId
    ? [opts.userId]
    : opts.scope === 'following' && me
      ? [me, ...(following.data ?? [])]
      : null;
  return useQuery({
    queryKey: ['wall', 'comment-activity', opts.userId ?? opts.scope ?? 'all', authorIds?.slice().sort().join(',') ?? 'all'],
    enabled: !!me && (!!opts.userId || opts.scope === 'all' || following.isSuccess),
    staleTime: 30_000,
    queryFn: async (): Promise<CommentActivity[]> => {
      let q = supabase
        .from('wall_comments')
        .select(
          `id, post_id, author_id, body, created_at, author:profiles!wall_comments_author_id_fkey(${AUTHOR}), ` +
            `post:wall_posts!inner(id, author_id, body, image_key, created_at, author:profiles!wall_posts_author_id_fkey(${AUTHOR}))`
        )
        .order('created_at', { ascending: false })
        .limit(40);
      if (authorIds) q = q.in('author_id', authorIds);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as unknown as (Omit<CommentActivity, 'post'> & { post: CommentActivity['post'] | CommentActivity['post'][] })[];
      return rows
        .map((r) => ({ ...r, post: Array.isArray(r.post) ? (r.post[0] ?? null) : r.post }))
        .filter((r) => r.post && r.post.author_id !== r.author_id);
    },
  });
}

/** Posts de un usuario (perfil: "momentos destacados" = los que tienen foto). */
export function useUserWallPosts(userId: string | undefined) {
  return useQuery({
    queryKey: ['wall', 'user', userId],
    enabled: !!userId,
    queryFn: async (): Promise<WallPost[]> => {
      const { data, error } = await withEmbedLimits(
        supabase
          .from('wall_posts')
          .select(POST_COLUMNS)
          .eq('author_id', userId as string)
          .order('created_at', { ascending: false })
          .limit(30)
      );
      if (error) throw new Error(error.message);
      return ((data ?? []) as unknown as Row[]).map(toPost);
    },
    staleTime: 30_000,
  });
}

/** Comprime y sube una imagen local a avatars/{uid}/... Devuelve key y medidas. */
export async function uploadPublicImage(uri: string): Promise<{ key: string; width: number; height: number }> {
  const img = await compressImage(uri);
  const { storage_key, upload_url } = await getUploadUrl({
    scope: 'avatar',
    mime: img.mime,
    bytes: img.bytes,
    ext: img.ext,
  });
  const res = await FileSystem.uploadAsync(upload_url, img.uri, {
    httpMethod: 'PUT',
    headers: { 'Content-Type': img.mime },
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`La subida falló (HTTP ${res.status}).`);
  return { key: storage_key, width: img.width, height: img.height };
}

export function useCreateWallPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ body, imageUri }: { body: string; imageUri: string | null }) => {
      const me = myId();
      if (!me) throw new Error('No hay sesión activa');
      const text = body.trim();
      if (!text && !imageUri) throw new Error('Escribí algo o agregá una foto.');
      const image = imageUri ? await uploadPublicImage(imageUri) : null;
      const { error } = await supabase.from('wall_posts').insert({
        author_id: me,
        body: text || null,
        image_key: image?.key ?? null,
        image_width: image?.width ?? null,
        image_height: image?.height ?? null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['wall'] });
      void qc.invalidateQueries({ queryKey: ['profile_counts', myId()] });
    },
  });
}

export function useDeleteWallPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (postId: string) => {
      const { error } = await supabase.from('wall_posts').delete().eq('id', postId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['wall'] });
      void qc.invalidateQueries({ queryKey: ['profile_counts', myId()] });
    },
  });
}

// ── Un post, me gusta, comentarios y compartir ─────────────────────

export function useWallPost(id: string | undefined) {
  return useQuery({
    queryKey: ['wall', 'post', id],
    enabled: !!id,
    queryFn: async (): Promise<WallPost | null> => {
      const { data, error } = await withEmbedLimits(
        supabase.from('wall_posts').select(POST_COLUMNS).eq('id', id as string)
      ).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? toPost(data as unknown as Row) : null;
    },
  });
}

/** IDs de los posts a los que les di me gusta. */
export function useMyLikes() {
  const me = useSession((s) => s.session?.user.id);
  return useQuery({
    queryKey: ['wall_likes', 'mine', me],
    enabled: !!me,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase.from('wall_likes').select('post_id').eq('user_id', me as string);
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => r.post_id as string);
    },
    staleTime: 60_000,
  });
}

export function useToggleLike() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ postId, like }: { postId: string; like: boolean }) => {
      const me = myId();
      if (!me) throw new Error('No hay sesión activa');
      const { error } = like
        ? await supabase.from('wall_likes').insert({ post_id: postId, user_id: me })
        : await supabase.from('wall_likes').delete().match({ post_id: postId, user_id: me });
      if (error && error.code !== '23505') throw new Error(error.message);
    },
    // Optimista: el corazón cambia al toque.
    onMutate: async ({ postId, like }) => {
      const key = ['wall_likes', 'mine', myId()];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<string[]>(key);
      qc.setQueryData<string[]>(key, (old = []) =>
        like ? [...new Set([...old, postId])] : old.filter((id) => id !== postId)
      );
      return { prev, key };
    },
    onError: (_e, _v, ctx) => {
      if (ctx) qc.setQueryData(ctx.key, ctx.prev);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['wall'] });
      void qc.invalidateQueries({ queryKey: ['wall_likes'] });
    },
  });
}

export function usePostComments(postId: string | undefined) {
  return useQuery({
    queryKey: ['wall_comments', postId],
    enabled: !!postId,
    queryFn: async (): Promise<WallComment[]> => {
      const base = `id, post_id, author_id, body, created_at, author:profiles!wall_comments_author_id_fkey(${AUTHOR})`;
      const fetch = (cols: string) =>
        supabase.from('wall_comments').select(cols).eq('post_id', postId as string).order('created_at', { ascending: true }).limit(200);
      let res = await fetch(`${base}, likes_count`);
      // Base sin la columna todavía: seguimos sin contador.
      if (res.error?.code === '42703') res = await fetch(base);
      if (res.error) throw new Error(res.error.message);
      const list = (res.data ?? []) as unknown as WallComment[];
      // Como en Instagram: los más likeados arriba; a igualdad, en orden de llegada.
      // Se ordena al cargar (no al tocar el corazón, para que no salten).
      return list
        .map((c, i) => ({ c, i }))
        .sort((a, b) => (b.c.likes_count ?? 0) - (a.c.likes_count ?? 0) || a.i - b.i)
        .map((x) => x.c);
    },
  });
}

/** IDs de los comentarios del post a los que les di me gusta. */
export function useMyCommentLikes(postId: string | undefined) {
  const me = myId();
  return useQuery({
    queryKey: ['wall_comment_likes', postId, me],
    enabled: !!postId && !!me,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('wall_comment_likes')
        .select('comment_id, comment:wall_comments!inner(post_id)')
        .eq('user_id', me as string)
        .eq('comment.post_id', postId as string);
      if (error) return []; // tabla todavía no creada: sin likes
      return (data ?? []).map((r) => r.comment_id as string);
    },
  });
}

export function useToggleCommentLike() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ commentId, like }: { commentId: string; postId: string; like: boolean }) => {
      const me = myId();
      if (!me) throw new Error('No hay sesión activa');
      const { error } = like
        ? await supabase.from('wall_comment_likes').insert({ comment_id: commentId, user_id: me })
        : await supabase.from('wall_comment_likes').delete().match({ comment_id: commentId, user_id: me });
      if (error && error.code !== '23505') throw new Error(error.message);
    },
    // Optimista: corazón y contador al toque, sin reordenar la lista.
    onMutate: ({ commentId, postId, like }) => {
      const likesKey = ['wall_comment_likes', postId, myId()];
      const commentsKey = ['wall_comments', postId];
      const prevLikes = qc.getQueryData<string[]>(likesKey);
      const prevComments = qc.getQueryData<WallComment[]>(commentsKey);
      qc.setQueryData<string[]>(likesKey, (old = []) => (like ? [...new Set([...old, commentId])] : old.filter((id) => id !== commentId)));
      qc.setQueryData<WallComment[]>(commentsKey, (old) =>
        old?.map((c) => (c.id === commentId ? { ...c, likes_count: Math.max(0, (c.likes_count ?? 0) + (like ? 1 : -1)) } : c))
      );
      return { likesKey, commentsKey, prevLikes, prevComments };
    },
    onError: (_e, _v, ctx) => {
      showToast({ title: 'No se pudo guardar el me gusta', subtitle: 'Probá de nuevo en un rato.', icon: 'alert-circle-outline' });
      if (!ctx) return;
      qc.setQueryData(ctx.likesKey, ctx.prevLikes);
      qc.setQueryData(ctx.commentsKey, ctx.prevComments);
    },
  });
}

export function useAddComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ postId, body }: { postId: string; body: string }) => {
      const me = myId();
      if (!me) throw new Error('No hay sesión activa');
      const text = body.trim();
      if (!text) throw new Error('Escribí un comentario.');
      const { error } = await supabase.from('wall_comments').insert({ post_id: postId, author_id: me, body: text });
      if (error) throw new Error(error.message);
    },
    onSuccess: (_d, { postId }) => {
      showToast({ title: 'Comentario publicado', subtitle: 'Le avisamos a quien publicó. Si te responden con @, te llega a vos.', icon: 'chatbubble-outline' });
      void qc.invalidateQueries({ queryKey: ['wall_comments', postId] });
      void qc.invalidateQueries({ queryKey: ['wall'] });
    },
  });
}

export function useDeleteComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (comment: { id: string; post_id: string }) => {
      const { error } = await supabase.from('wall_comments').delete().eq('id', comment.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: (_d, c) => {
      void qc.invalidateQueries({ queryKey: ['wall_comments', c.post_id] });
      void qc.invalidateQueries({ queryKey: ['wall'] });
    },
  });
}

/**
 * Link público de un post. La página de ese dominio tiene que abrir la app
 * (paapp://wall/{id}) o mandar a descargarla — ver SHARE_BASE_URL.
 */
export const SHARE_BASE_URL = 'https://programadoresargentina.com/app/post/';

export function postShareUrl(postId: string): string {
  return `${SHARE_BASE_URL}${postId}`;
}

export async function sharePost(post: Pick<WallPost, 'id' | 'body' | 'author'>): Promise<void> {
  const excerpt = (post.body ?? '').trim().slice(0, 140);
  const who = post.author?.display_name ?? 'Alguien';
  const url = postShareUrl(post.id);
  await Share.share({
    message: `${who} en IT Argentina${excerpt ? `: "${excerpt}${(post.body ?? '').length > 140 ? '…' : ''}"` : ''}\n\nMiralo en la app: ${url}`,
    url,
  });
}

/** Editar el texto de un post propio (la imagen no se cambia). */
export function useUpdateWallPost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) => {
      const text = body.trim();
      const { error } = await supabase.from('wall_posts').update({ body: text || null }).eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['wall'] }),
  });
}

/** Link público de un perfil (página en programadoresargentina.com/app/user/{id}). */
export function profileShareUrl(userId: string): string {
  return `https://programadoresargentina.com/app/user/${userId}`;
}

export async function shareProfile(p: { id: string; display_name: string; username?: string | null }): Promise<void> {
  const url = profileShareUrl(p.id);
  await Share.share({
    message: `${p.display_name}${p.username ? ` (@${p.username})` : ''} en IT Argentina\n\n${url}`,
    url,
  });
}
