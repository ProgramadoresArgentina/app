/**
 * Posts/artículos (tipo Medium): CRUD directo contra Supabase (protegido por
 * RLS admin-only en insert/update/delete) + notify-post para el push.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { invokeFunction, supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryClient';

export interface PostSummary {
  id: string;
  title: string;
  cover_key: string | null;
  excerpt: string | null;
  published_at: string | null;
  notified_at: string | null;
  author_id: string;
  created_at: string;
}

export interface Post extends PostSummary {
  body_html: string;
  updated_at: string;
}

const PAGE_SIZE = 15;
const SUMMARY_COLUMNS = 'id, title, cover_key, excerpt, published_at, notified_at, author_id, created_at';

/** Feed público: solo publicados, más recientes primero, infinite scroll. */
export function usePosts() {
  return useInfiniteQuery({
    queryKey: queryKeys.posts,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase
        .from('posts')
        .select(SUMMARY_COLUMNS)
        .not('published_at', 'is', null)
        .order('published_at', { ascending: false })
        .range(pageParam * PAGE_SIZE, (pageParam + 1) * PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      return { items: (data ?? []) as PostSummary[], page: pageParam };
    },
    getNextPageParam: (last) => (last.items.length === PAGE_SIZE ? last.page + 1 : undefined),
  });
}

/** Vista de gestión del admin: incluye borradores (RLS se los deja ver). */
export function useAdminPosts(enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminPosts,
    enabled,
    queryFn: async (): Promise<PostSummary[]> => {
      const { data, error } = await supabase
        .from('posts')
        .select(SUMMARY_COLUMNS)
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []) as PostSummary[];
    },
  });
}

export function usePost(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.post(id ?? ''),
    enabled: !!id,
    queryFn: async (): Promise<Post> => {
      const { data, error } = await supabase
        .from('posts')
        .select('*')
        .eq('id', id as string)
        .single();
      if (error) throw new Error(error.message);
      return data as Post;
    },
  });
}

/** Texto plano ~200 chars a partir del HTML del editor, para cards y push. */
export function htmlToExcerpt(html: string, maxLen = 200): string {
  const text = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

export interface PostInput {
  title: string;
  body_html: string;
  cover_key: string | null;
}

function invalidatePostLists(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: queryKeys.posts });
  qc.invalidateQueries({ queryKey: queryKeys.adminPosts });
}

export function useCreatePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: PostInput & { publish: boolean }): Promise<Post> => {
      const { data: auth } = await supabase.auth.getUser();
      const authorId = auth.user?.id;
      if (!authorId) throw new Error('No hay sesión activa.');
      const { data, error } = await supabase
        .from('posts')
        .insert({
          author_id: authorId,
          title: input.title,
          body_html: input.body_html,
          cover_key: input.cover_key,
          excerpt: htmlToExcerpt(input.body_html),
          published_at: input.publish ? new Date().toISOString() : null,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as Post;
    },
    onSuccess: () => invalidatePostLists(qc),
  });
}

export function useUpdatePost(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: PostInput): Promise<Post> => {
      const { data, error } = await supabase
        .from('posts')
        .update({
          title: input.title,
          body_html: input.body_html,
          cover_key: input.cover_key,
          excerpt: htmlToExcerpt(input.body_html),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as Post;
    },
    onSuccess: () => {
      invalidatePostLists(qc);
      qc.invalidateQueries({ queryKey: queryKeys.post(id) });
    },
  });
}

export function useSetPostPublished(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (publish: boolean) => {
      const { error } = await supabase
        .from('posts')
        .update({ published_at: publish ? new Date().toISOString() : null })
        .eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      invalidatePostLists(qc);
      qc.invalidateQueries({ queryKey: queryKeys.post(id) });
    },
  });
}

export function useDeletePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('posts').delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => invalidatePostLists(qc),
  });
}

export function useNotifyPost() {
  return useMutation({
    mutationFn: async (postId: string) => invokeFunction<{ sent: number }>('notify-post', { post_id: postId }),
  });
}
