/**
 * Descubrir: gente para seguir (suggested_people), grupos públicos
 * (explore_public_groups / join_public_group) y reacciones rápidas en
 * publicaciones (wall_reactions).
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryClient';
import { useSession } from '@/stores/session';

export interface SuggestedPerson {
  id: string;
  username: string;
  display_name: string;
  avatar_key: string | null;
  province: string | null;
  role: string | null;
  reason: string;
}

export function useSuggestedPeople(limit = 12) {
  const me = useSession((s) => s.session?.user.id);
  return useQuery({
    queryKey: ['suggested_people', me, limit],
    enabled: !!me,
    queryFn: async (): Promise<SuggestedPerson[]> => {
      const { data, error } = await supabase.rpc('suggested_people', { p_limit: limit });
      if (error) throw new Error(error.message);
      return (data ?? []) as SuggestedPerson[];
    },
    staleTime: 5 * 60_000,
  });
}

export interface PublicGroup {
  id: string;
  title: string;
  description: string | null;
  avatar_key: string | null;
  requires_approval: boolean;
  member_count: number;
  last_message_at: string | null;
  is_member: boolean;
  request_pending: boolean;
  /** Pueden faltar si la base todavía no tiene la versión nueva del RPC. */
  created_at?: string | null;
  member_preview?: { id: string; display_name: string; avatar_key: string | null }[] | null;
}

const GROUPS_PAGE = 20;

/**
 * Grupos públicos, de a 20 (scroll infinito): primero aquellos en los que
 * no estás, después los tuyos. Si la base todavía no tiene p_offset, cae a
 * la versión vieja (una sola página) y ordena acá.
 */
export function usePublicGroups(query: string, enabled = true) {
  const q = query.trim();
  return useInfiniteQuery({
    queryKey: ['public_groups', q],
    enabled,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<PublicGroup[]> => {
      const res = await supabase.rpc('explore_public_groups', { p_query: q || null, p_limit: GROUPS_PAGE, p_offset: pageParam });
      if (!res.error) return (res.data ?? []) as PublicGroup[];
      if (pageParam > 0) return [];
      const old = await supabase.rpc('explore_public_groups', { p_query: q || null, p_limit: 50 });
      if (old.error) throw new Error(old.error.message);
      return ((old.data ?? []) as PublicGroup[]).sort((a, b) => Number(a.is_member) - Number(b.is_member));
    },
    getNextPageParam: (last, all) => (last.length === GROUPS_PAGE ? all.length * GROUPS_PAGE : undefined),
    staleTime: 60_000,
  });
}

/** Unirse (si no requiere aprobación) o pedir entrar. */
export function useJoinPublicGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (g: Pick<PublicGroup, 'id' | 'requires_approval'>): Promise<'joined' | 'requested'> => {
      if (g.requires_approval) {
        const { error } = await supabase.rpc('request_group_access', { p_conversation_id: g.id });
        if (error && !/pending/i.test(error.message)) throw new Error(error.message);
        return 'requested';
      }
      const { error } = await supabase.rpc('join_public_group', { p_conversation_id: g.id });
      if (error) throw new Error(error.message);
      return 'joined';
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['public_groups'] });
      void qc.invalidateQueries({ queryKey: queryKeys.chats });
    },
  });
}

// ── Reacciones rápidas ──────────────────────────────────────────────

export const REACTIONS = ['🔥', '👏', '😂'] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface PostReactions {
  counts: Record<Reaction, number>;
  mine: Set<Reaction>;
}

/** Reacciones de varios posts en una sola query (los visibles del feed). */
export function useReactions(postIds: string[]) {
  const me = useSession((s) => s.session?.user.id);
  const key = postIds.slice().sort().join(',');
  return useQuery({
    queryKey: ['wall_reactions', key],
    enabled: postIds.length > 0,
    queryFn: async (): Promise<Record<string, PostReactions>> => {
      const { data, error } = await supabase.from('wall_reactions').select('post_id, user_id, emoji').in('post_id', postIds);
      if (error) throw new Error(error.message);
      const out: Record<string, PostReactions> = {};
      for (const id of postIds) out[id] = { counts: { '🔥': 0, '👏': 0, '😂': 0 }, mine: new Set() };
      for (const r of (data ?? []) as { post_id: string; user_id: string; emoji: Reaction }[]) {
        const entry = out[r.post_id];
        if (!entry || !(r.emoji in entry.counts)) continue;
        entry.counts[r.emoji] += 1;
        if (r.user_id === me) entry.mine.add(r.emoji);
      }
      return out;
    },
    staleTime: 30_000,
  });
}

export function useToggleReaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ postId, emoji, on }: { postId: string; emoji: Reaction; on: boolean }) => {
      const me = useSession.getState().session?.user.id;
      if (!me) throw new Error('No hay sesión activa');
      const { error } = on
        ? await supabase.from('wall_reactions').insert({ post_id: postId, user_id: me, emoji })
        : await supabase.from('wall_reactions').delete().match({ post_id: postId, user_id: me, emoji });
      if (error && error.code !== '23505') throw new Error(error.message);
    },
    // Optimista sobre todas las queries de reacciones que incluyan el post.
    onMutate: ({ postId, emoji, on }) => {
      qc.setQueriesData<Record<string, PostReactions>>({ queryKey: ['wall_reactions'] }, (old) => {
        if (!old?.[postId]) return old;
        const cur = old[postId];
        const mine = new Set(cur.mine);
        if (on) mine.add(emoji);
        else mine.delete(emoji);
        return {
          ...old,
          [postId]: { counts: { ...cur.counts, [emoji]: Math.max(0, cur.counts[emoji] + (on ? 1 : -1)) }, mine },
        };
      });
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ['wall_reactions'] }),
  });
}
