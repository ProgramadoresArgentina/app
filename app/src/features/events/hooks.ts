import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Share } from 'react-native';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { supabase } from '@/lib/supabase';
import { showToast } from '@/components/Toast';
import type { Event, EventRsvp } from '@/lib/types';

const PAGE_SIZE = 20;

export function useUpcomingEvents(province?: string | null) {
  return useQuery({
    queryKey: ['events', 'upcoming', province ?? null],
    queryFn: async (): Promise<Event[]> => {
      let q = supabase
        .from('events')
        .select('*')
        .gte('starts_at', new Date().toISOString())
        .order('starts_at', { ascending: true })
        .limit(5);

      if (province && province !== 'Argentina') {
        q = q.or(`province.eq.${province},is_online.eq.true,province.is.null`);
      }

      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return (data ?? []) as Event[];
    },
    staleTime: 60_000,
  });
}

// Sin ends_at, asumimos ~3hs de duración típica para decidir si "sigue en curso".
const ASSUMED_DURATION_MS = 3 * 3_600_000;

export function useAllEvents(province?: string | null) {
  return useInfiniteQuery({
    queryKey: ['events', 'all', province ?? null],
    queryFn: async ({ pageParam = 0 }): Promise<{ items: Event[]; nextOffset: number | null }> => {
      const now = new Date().toISOString();
      const inProgressThreshold = new Date(Date.now() - ASSUMED_DURATION_MS).toISOString();

      // No terminados: con ends_at explícito que no haya pasado, o sin ends_at
      // pero arrancado dentro de la ventana asumida (incluye futuros y en curso).
      let q = supabase
        .from('events')
        .select('*')
        .or(`ends_at.gte.${now},and(ends_at.is.null,starts_at.gte.${inProgressThreshold})`)
        .order('starts_at', { ascending: true })
        .range(pageParam, pageParam + PAGE_SIZE - 1);

      if (province && province !== 'Argentina') {
        q = q.or(`province.eq.${province},is_online.eq.true,province.is.null`);
      }

      const { data, error } = await q;
      if (error) throw new Error(error.message);
      const items = (data ?? []) as Event[];
      return { items, nextOffset: items.length === PAGE_SIZE ? pageParam + PAGE_SIZE : null };
    },
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset,
    staleTime: 30_000,
  });
}

function scopeQuery<T extends { or: (f: string) => T }>(q: T, province?: string | null): T {
  return province && province !== 'Argentina'
    ? q.or(`province.eq.${province},is_online.eq.true,province.is.null`)
    : q;
}

/**
 * Eventos que se solapan con [from, to) — para la vista calendario. Sin
 * ends_at asumimos la duración típica. Incluye pasados (se puede navegar hacia atrás).
 */
export function useEventsInRange(from: Date, to: Date, province?: string | null) {
  const fromIso = from.toISOString();
  const toIso = to.toISOString();
  return useQuery({
    queryKey: ['events', 'range', fromIso, toIso, province ?? null],
    queryFn: async (): Promise<Event[]> => {
      const startedWindow = new Date(from.getTime() - ASSUMED_DURATION_MS).toISOString();
      const q = supabase
        .from('events')
        .select('*')
        .lt('starts_at', toIso)
        .or(`ends_at.gte.${fromIso},and(ends_at.is.null,starts_at.gte.${startedWindow})`)
        .order('starts_at', { ascending: true })
        .limit(500);
      const { data, error } = await scopeQuery(q, province);
      if (error) throw new Error(error.message);
      return (data ?? []) as Event[];
    },
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
}

/** Búsqueda por título, lugar o descripción (pasados recientes + futuros). */
export function useSearchEvents(term: string, province?: string | null) {
  // Sacamos los caracteres que rompen la sintaxis de filtros de PostgREST.
  const clean = term.replace(/[%,()*"\\]/g, ' ').trim();
  return useQuery({
    queryKey: ['events', 'search', clean.toLowerCase(), province ?? null],
    enabled: clean.length >= 2,
    queryFn: async (): Promise<Event[]> => {
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
      const like = `%${clean}%`;
      const q = supabase
        .from('events')
        .select('*')
        .gte('starts_at', since)
        .or(`title.ilike."${like}",location.ilike."${like}",description.ilike."${like}"`)
        .order('starts_at', { ascending: true })
        .limit(60);
      const { data, error } = await scopeQuery(q, province);
      if (error) throw new Error(error.message);
      return (data ?? []) as Event[];
    },
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
}

export function useEvent(id: string | undefined) {
  return useQuery({
    queryKey: ['events', 'detail', id],
    enabled: !!id,
    queryFn: async (): Promise<Event> => {
      const { data, error } = await supabase
        .from('events')
        .select('*')
        .eq('id', id as string)
        .single();
      if (error) throw new Error(error.message);
      return data as Event;
    },
  });
}

export interface EventSaver {
  id: string;
  username: string;
  display_name: string;
  avatar_key: string | null;
}

/** Quiénes guardaron cada evento (para el avatar stack + contador). */
export function useEventSavers(eventIds: string[]) {
  const key = [...eventIds].sort().join(',');
  return useQuery({
    queryKey: ['event_rsvps', 'savers', key],
    enabled: eventIds.length > 0,
    queryFn: async (): Promise<Map<string, EventSaver[]>> => {
      const { data, error } = await supabase
        .from('event_rsvps')
        .select('event_id, user:profiles(id, username, display_name, avatar_key)')
        .in('event_id', eventIds);
      if (error) throw new Error(error.message);
      const map = new Map<string, EventSaver[]>();
      for (const row of (data ?? []) as unknown as { event_id: string; user: EventSaver | null }[]) {
        if (!row.user) continue;
        const list = map.get(row.event_id) ?? [];
        list.push(row.user);
        map.set(row.event_id, list);
      }
      return map;
    },
    staleTime: 30_000,
  });
}

export function useDeleteEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (eventId: string) => {
      const { error } = await supabase.from('events').delete().eq('id', eventId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['events'] }),
  });
}

export function useMyRsvps() {
  return useQuery({
    queryKey: ['event_rsvps', 'mine'],
    queryFn: async (): Promise<EventRsvp[]> => {
      const { data, error } = await supabase
        .from('event_rsvps')
        .select('*')
        .eq('user_id', (await supabase.auth.getUser()).data.user?.id ?? '');
      if (error) throw new Error(error.message);
      return (data ?? []) as EventRsvp[];
    },
  });
}

export interface CreateEventInput {
  title: string;
  description?: string;
  starts_at: string;
  ends_at?: string;
  is_online: boolean;
  province?: string | null;
  location?: string;
  link?: string;
  cover_key?: string | null;
}

export function useCreateEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateEventInput): Promise<Event> => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('No hay sesión activa.');
      const { data, error } = await supabase
        .from('events')
        .insert({ ...input, created_by: user.id })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as Event;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
}

/** Editar un evento propio (la base solo deja al creador: events_update_own). */
export function useUpdateEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: CreateEventInput & { id: string }): Promise<Event> => {
      const { data, error } = await supabase
        .from('events')
        .update({
          ...input,
          description: input.description ?? null,
          location: input.location ?? null,
          link: input.link ?? null,
        })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as Event;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
}

export function useToggleRsvp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ eventId, notify }: { eventId: string; notify: boolean }): Promise<'saved' | 'removed'> => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('No hay sesión activa.');

      // Check if RSVP exists
      const { data: existing } = await supabase
        .from('event_rsvps')
        .select('*')
        .eq('event_id', eventId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (existing) {
        // If notify matches, remove RSVP (toggle off)
        if (existing.notify === notify) {
          await supabase
            .from('event_rsvps')
            .delete()
            .eq('event_id', eventId)
            .eq('user_id', user.id);
          return 'removed';
        } else {
          // Update notify preference
          await supabase
            .from('event_rsvps')
            .update({ notify, status: 'going' })
            .eq('event_id', eventId)
            .eq('user_id', user.id);
        }
      } else {
        await supabase
          .from('event_rsvps')
          .insert({ event_id: eventId, user_id: user.id, status: 'going', notify });
      }
      return notify ? 'saved' : 'removed';
    },
    onSuccess: (result) => {
      showToast(
        result === 'saved'
          ? { title: 'Evento guardado', subtitle: 'Te avisamos 1 hora antes de que empiece. Lo tenés en Guardados.', icon: 'bookmark' }
          : { title: 'Lo sacaste de Guardados', subtitle: 'Ya no te vamos a avisar antes de que empiece.', icon: 'bookmark-outline' }
      );
      void qc.invalidateQueries({ queryKey: ['event_rsvps', 'mine'] });
      void qc.invalidateQueries({ queryKey: ['event_rsvps', 'savers'] });
    },
  });
}

/** Link público de un evento (landing en la web que abre la app si está instalada). */
export function eventShareUrl(id: string): string {
  return `https://programadoresargentina.com/app/events/${id}`;
}

/** Hoja nativa de compartir (igual que posts y perfiles). */
export async function shareEvent(e: Pick<Event, 'id' | 'title' | 'starts_at' | 'is_online' | 'location' | 'province'>): Promise<void> {
  const url = eventShareUrl(e.id);
  const when = format(new Date(e.starts_at), "EEEE d 'de' MMMM, HH:mm 'hs'", { locale: es });
  const where = e.is_online ? 'Online' : [e.location, e.province].filter(Boolean).join(', ') || 'Presencial';
  await Share.share({
    message: `${e.title}\n${when} · ${where}\n\nMiralo en IT Argentina: ${url}`,
    url,
  });
}
