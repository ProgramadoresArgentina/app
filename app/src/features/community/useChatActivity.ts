/**
 * Actividad de chat por día de un usuario (para el heatmap de racha del
 * perfil). Usa la RPC chat_activity, que expone solo conteos agregados
 * por día — nunca contenido de mensajes ni de qué conversación vienen.
 */
import { useQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';

const DAY_MS = 24 * 60 * 60 * 1000;

export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function useChatActivity(userId: string | undefined, days: number) {
  const query = useQuery({
    queryKey: ['chat_activity', userId, days],
    enabled: !!userId && days > 0,
    queryFn: async (): Promise<Map<string, number>> => {
      const { data, error } = await supabase.rpc('chat_activity', {
        p_user_id: userId,
        p_days: days,
      });
      if (error) throw new Error(error.message);
      const map = new Map<string, number>();
      for (const row of (data ?? []) as { day: string; count: number }[]) {
        map.set(row.day, row.count);
      }
      return map;
    },
    staleTime: 60_000,
  });

  const counts = query.data;

  // Racha actual: días consecutivos activos terminando hoy (o ayer si
  // hoy todavía no tuvo actividad — la racha sigue "viva" hasta medianoche).
  let streak = 0;
  if (counts) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let cursor = today;
    if (!counts.get(dayKey(cursor))) cursor = new Date(cursor.getTime() - DAY_MS);
    while (counts.get(dayKey(cursor))) {
      streak++;
      cursor = new Date(cursor.getTime() - DAY_MS);
    }
  }

  return { ...query, counts, streak };
}
