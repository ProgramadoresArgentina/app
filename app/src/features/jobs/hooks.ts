/**
 * Empleos v2: publicaciones que llegan por la API post-job como un único
 * mensaje (descripción + link juntos). `job_post_matches` marca los que
 * encajaron con el perfil del usuario (match por teléfono).
 */
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

export interface JobPost {
  id: string;
  message: string;
  created_at: string;
}

const PAGE_SIZE = 20;

export function useJobPosts() {
  return useInfiniteQuery({
    queryKey: ['job_posts'],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase
        .from('job_posts')
        .select('id, message, created_at')
        .order('created_at', { ascending: false })
        .range(pageParam * PAGE_SIZE, (pageParam + 1) * PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      return { items: (data ?? []) as JobPost[], page: pageParam };
    },
    getNextPageParam: (last) =>
      last.items.length === PAGE_SIZE ? last.page + 1 : undefined,
  });
}

/** Ids de empleos que encajaron con mi perfil (RLS: solo los propios). */
export function useMyJobMatches() {
  return useQuery({
    queryKey: ['job_post_matches'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('job_post_matches')
        .select('job_post_id');
      if (error) throw new Error(error.message);
      return new Set((data ?? []).map((m) => m.job_post_id as string));
    },
  });
}
