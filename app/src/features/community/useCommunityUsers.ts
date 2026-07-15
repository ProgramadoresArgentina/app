/**
 * Usuarios de la comunidad: listado paginado alfabético + búsqueda con
 * debounce por nombre o @usuario. Fuente única para nuevo chat, nuevo
 * grupo y agregar miembros (antes cada pantalla duplicaba esta lógica).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import type { Profile } from '@/lib/types';

export type CommunityUser = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key'> & {
  bio?: string | null;
  province?: string | null;
  looking_for_work?: boolean;
  tech_stack?: string[];
};

const PAGE_SIZE = 30;
const FIELDS = 'id,username,display_name,avatar_key,bio,province,looking_for_work,tech_stack';

/** `province` filtra el browse por esa provincia exacta; null/undefined = todo el país. */
export function useCommunityUsers(enabled = true, province?: string | null) {
  const userId = useSession((s) => s.session?.user.id);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CommunityUser[]>([]);
  const [searching, setSearching] = useState(false);

  const [allUsers, setAllUsers] = useState<CommunityUser[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const fetchingPageRef = useRef<number | null>(null);

  // Reset al deshabilitar (p.ej. cerrar el sheet que lo usa)
  useEffect(() => {
    if (!enabled) {
      setQuery('');
      setResults([]);
      setAllUsers([]);
      setPage(0);
      setHasMore(true);
      fetchingPageRef.current = null;
    }
  }, [enabled]);

  // Reset de paginación al cambiar de provincia (mismo enabled, nuevo filtro)
  useEffect(() => {
    if (!enabled) return;
    setAllUsers([]);
    setPage(0);
    setHasMore(true);
    fetchingPageRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [province]);

  // Browse paginado (sin búsqueda)
  useEffect(() => {
    if (!enabled || !userId) return;
    if (fetchingPageRef.current === page) return;
    fetchingPageRef.current = page;
    setLoading(true);
    let q = supabase.from('profiles').select(FIELDS).neq('id', userId).order('display_name');
    if (province) q = q.eq('province', province);
    q
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)
      .then(({ data, error }) => {
        fetchingPageRef.current = null;
        setLoading(false);
        if (error || !data) return;
        const items = data as CommunityUser[];
        setAllUsers((prev) => (page === 0 ? items : [...prev, ...items]));
        setHasMore(items.length === PAGE_SIZE);
      });
  }, [enabled, userId, page, province]);

  // Búsqueda con debounce
  useEffect(() => {
    if (!enabled) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const handle = setTimeout(async () => {
      setSearching(true);
      const { data } = await supabase
        .from('profiles')
        .select(FIELDS)
        .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
        .neq('id', userId ?? '')
        .limit(30);
      setSearching(false);
      setResults((data as CommunityUser[]) ?? []);
    }, 300);
    return () => clearTimeout(handle);
  }, [enabled, query, userId]);

  const isSearch = query.trim().length >= 2;

  const loadMore = useCallback(() => {
    if (!isSearch && hasMore && !loading) setPage((p) => p + 1);
  }, [isSearch, hasMore, loading]);

  return {
    query,
    setQuery,
    /** Resultados de búsqueda si hay query (≥2 chars); si no, el browse paginado. */
    users: isSearch ? results : allUsers,
    isSearch,
    searching,
    loading,
    loadMore,
  };
}
