/**
 * Listado de chats del usuario con último mensaje, contador de no leídos
 * y (en DMs) el perfil del otro participante. Se invalida vía realtime.
 *
 * CONTRATO: el módulo de comunidad importa useChats para el picker de
 * "enviar a un chat".
 */
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { queryClient, queryKeys } from '@/lib/queryClient';
import { getCachedChats, upsertChatsList } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import type {
  ChatListItem,
  Conversation,
  MemberRole,
  Message,
  NotifLevel,
  Profile,
} from '@/lib/types';

interface MembershipRow {
  role: MemberRole;
  unread_count: number;
  muted_until: string | null;
  last_read_at: string;
  notif_level: NotifLevel;
  mentioned: boolean;
  conversation: Conversation;
}

type LastMessageRow = Pick<
  Message,
  'id' | 'body' | 'type' | 'sender_id' | 'created_at' | 'deleted_at'
> & { sender: Pick<Profile, 'display_name'> | null };

type OtherMemberRow = {
  conversation_id: string;
  last_read_at: string | null;
  profile: Pick<
    Profile,
    'id' | 'username' | 'display_name' | 'avatar_key' | 'last_seen_at' | 'show_presence'
  > | null;
};

async function fetchChatsFromServer(userId: string): Promise<ChatListItem[]> {
  const { data, error } = await supabase
    .from('conversation_members')
    .select('role,unread_count,muted_until,last_read_at,notif_level,mentioned,conversation:conversations(*)')
    .eq('user_id', userId);
  if (error) throw new Error(error.message);

  const memberships = (data as unknown as MembershipRow[]).filter((m) => m.conversation);
  const dmIds = memberships
    .filter((m) => m.conversation.type === 'dm')
    .map((m) => m.conversation.id);

  // Otro participante de cada DM (una sola query).
  const othersByConv = new Map<string, NonNullable<OtherMemberRow['profile']>>();
  const otherReadAt = new Map<string, string | null>();
  if (dmIds.length > 0) {
    const { data: others, error: othersErr } = await supabase
      .from('conversation_members')
      .select(
        'conversation_id,last_read_at,profile:profiles(id,username,display_name,avatar_key,last_seen_at,show_presence)'
      )
      .in('conversation_id', dmIds)
      .neq('user_id', userId);
    if (othersErr) throw new Error(othersErr.message);
    for (const row of (others ?? []) as unknown as OtherMemberRow[]) {
      if (row.profile) othersByConv.set(row.conversation_id, row.profile);
      otherReadAt.set(row.conversation_id, row.last_read_at ?? null);
    }
  }

  // Último mensaje por conversación (en paralelo).
  const lastMessages = await Promise.all(
    memberships.map(async (m) => {
      const { data: msg } = await supabase
        .from('messages')
        .select(
          'id,body,type,sender_id,created_at,deleted_at,sender:profiles!messages_sender_id_fkey(display_name)'
        )
        .eq('conversation_id', m.conversation.id)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();
      return msg as unknown as LastMessageRow | null;
    })
  );

  const items: ChatListItem[] = memberships.map((m, i) => {
    const last = lastMessages[i] ?? null;
    return {
      conversation: m.conversation,
      membership: {
        role: m.role,
        unread_count: m.unread_count,
        muted_until: m.muted_until,
        last_read_at: m.last_read_at,
        notif_level: m.notif_level,
        mentioned: m.mentioned,
      },
      last_message: last
        ? {
            id: last.id,
            body: last.body,
            type: last.type,
            sender_id: last.sender_id,
            created_at: last.created_at,
            deleted_at: last.deleted_at,
            sender_name: last.sender?.display_name,
          }
        : null,
      other_member: othersByConv.get(m.conversation.id),
      other_member_last_read_at: otherReadAt.get(m.conversation.id) ?? null,
    };
  });

  const now = Date.now();
  // Hide DMs that have never had a message (e.g. created before lazy-DM flow)
  const filtered = items.filter(
    (it) => it.conversation.type !== 'dm' || it.last_message !== null
  );

  filtered.sort((a, b) => {
    const aPinned = !!a.conversation.pinned_until && new Date(a.conversation.pinned_until).getTime() > now;
    const bPinned = !!b.conversation.pinned_until && new Date(b.conversation.pinned_until).getTime() > now;
    if (aPinned && !bPinned) return -1;
    if (!aPinned && bPinned) return 1;
    return new Date(b.conversation.last_message_at).getTime() - new Date(a.conversation.last_message_at).getTime();
  });
  return filtered;
}

async function fetchChats(userId: string): Promise<ChatListItem[]> {
  try {
    const items = await fetchChatsFromServer(userId);
    upsertChatsList(userId, items);
    return items;
  } catch (err) {
    const cached = getCachedChats(userId);
    if (cached.length > 0) return cached;
    throw err;
  }
}

export function useChats(): UseQueryResult<ChatListItem[], Error> {
  const userId = useSession((s) => s.session?.user.id);

  const query = useQuery({
    queryKey: queryKeys.chats,
    queryFn: () => fetchChats(userId as string),
    enabled: !!userId,
    placeholderData: () => {
      if (!userId) return undefined;
      const cached = getCachedChats(userId);
      return cached.length > 0 ? cached : undefined;
    },
  });

  // Refetch cuando la app/tab vuelve al primer plano.
  useEffect(() => {
    if (!userId) return;
    const invalidate = () => void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
    if (Platform.OS === 'web') {
      const onVisible = () => { if ((document as Document).visibilityState === 'visible') invalidate(); };
      document.addEventListener('visibilitychange', onVisible);
      return () => document.removeEventListener('visibilitychange', onVisible);
    }
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') invalidate(); });
    return () => sub.remove();
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.chats });
    };
    // Nombre único por instancia: evita conflictos cuando el hook
    // se monta en múltiples componentes simultáneos (ej: lista + nuevo grupo).
    const channelId = `chats-feed:${userId}:${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(channelId)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        invalidate
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversations' },
        invalidate
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversation_members',
          filter: `user_id=eq.${userId}`,
        },
        invalidate
      )
      .on(
        'postgres_changes',
        {
          // Sin filtro: captura cuando CUALQUIER miembro actualiza last_read_at
          // (necesario para que el remitente vea el tick azul en tiempo real).
          event: 'UPDATE',
          schema: 'public',
          table: 'conversation_members',
        },
        invalidate
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  return query;
}

/** Membership propio en una conversación (para saber si está silenciada). */
export function useMyMembership(conversationId: string) {
  const userId = useSession((s) => s.session?.user.id);
  return useQuery({
    queryKey: ['my_membership', conversationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('conversation_members')
        .select('muted_until,notif_level')
        .eq('conversation_id', conversationId)
        .eq('user_id', userId ?? '')
        .single();
      if (error) return null;
      return data as Pick<MembershipRow, 'muted_until' | 'notif_level'>;
    },
    enabled: !!userId,
  });
}

/** true si la conversación está silenciada por el usuario actual. */
export function isMembershipMuted(membership: { muted_until: string | null } | null | undefined): boolean {
  return !!membership?.muted_until && new Date(membership.muted_until) > new Date();
}
