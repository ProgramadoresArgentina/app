import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryClient';
import { useSession } from '@/stores/session';

export interface AppNotification {
  id: string;
  type: 'event_reminder' | 'job_match' | 'job_broadcast' | 'post' | 'mention' | 'follow' | 'like' | 'comment' | 'digest';
  title: string;
  body: string | null;
  url: string | null;
  read_at: string | null;
  created_at: string;
  /** Quién la generó (seguidor, quien te mencionó); null en eventos/trabajos/posts. */
  actor: { id: string; display_name: string; avatar_key: string | null } | null;
}

export function useNotifications() {
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: async (): Promise<AppNotification[]> => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*, actor:profiles!notifications_actor_id_fkey(id, display_name, avatar_key)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return (data ?? []) as AppNotification[];
    },
    staleTime: 30_000,
    // Respaldo del realtime: si se perdió un evento, el badge se pone al día.
    refetchInterval: 60_000,
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', user.id)
        .is('read_at', null);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: queryKeys.notifications }),
  });
}

/** Refresca la lista/badge en vivo cuando llega una notificación nueva. */
export function useNotificationsRealtime(): void {
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        () => void qc.invalidateQueries({ queryKey: queryKeys.notifications })
      )
      // Los "me gusta" agrupados actualizan la misma notificación.
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        () => void qc.invalidateQueries({ queryKey: queryKeys.notifications })
      )
      .subscribe();
    // Al volver a la app (el realtime se corta en segundo plano), refrescar.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void qc.invalidateQueries({ queryKey: queryKeys.notifications });
    });
    return () => {
      sub.remove();
      void supabase.removeChannel(channel);
    };
  }, [userId, qc]);
}
