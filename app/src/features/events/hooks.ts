import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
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

export function useAllEvents(province?: string | null) {
  return useInfiniteQuery({
    queryKey: ['events', 'all', province ?? null],
    queryFn: async ({ pageParam = 0 }): Promise<{ items: Event[]; nextOffset: number | null }> => {
      let q = supabase
        .from('events')
        .select('*')
        .gte('starts_at', new Date().toISOString())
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

export function useToggleRsvp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ eventId, notify }: { eventId: string; notify: boolean }) => {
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
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['event_rsvps', 'mine'] });
    },
  });
}
