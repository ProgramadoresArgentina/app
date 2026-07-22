/**
 * Mensajes de una conversación: paginación infinita por cursor
 * (created_at, id) descendente, cache sqlite para apertura instantánea,
 * realtime (INSERT/UPDATE de messages + reacciones) y recibos.
 */
import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import {
  useInfiniteQuery,
  useQuery,
  type UseInfiniteQueryResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';

import { getCachedMessages, upsertMessages, type MessageCursor } from '@/lib/db';
import { queryClient, queryKeys } from '@/lib/queryClient';
import {
  findMessageInCache,
  getPendingMessages,
  upsertMessageInQueryCache,
  type MessagesData,
  type MessagesPage,
} from '@/lib/sendQueue';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { normalizeReplyTo } from '@/lib/types';
import type { Message, MessageReaction, MessageWithMeta } from '@/lib/types';

const PAGE_SIZE = 30;

/** Select con joins para hidratar sender, attachments, reacciones y reply. */
export const MESSAGE_SELECT = `*,
  sender:profiles!messages_sender_id_fkey(id,username,display_name,avatar_key,tech_stack,looking_for_work,province),
  attachments(*),
  reactions:message_reactions(*),
  reply_to:messages!reply_to_id(id,body,type,deleted_at,sender:profiles!messages_sender_id_fkey(display_name))`;

async function fetchPage(
  conversationId: string,
  cursor: MessageCursor | null
): Promise<MessagesPage> {
  let serverItems: MessageWithMeta[];
  try {
    let q = supabase
      .from('messages')
      .select(MESSAGE_SELECT)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(PAGE_SIZE);
    if (cursor) {
      q = q.or(
        `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`
      );
    }
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    serverItems = (data as unknown as Record<string, unknown>[]).map((m) => ({
      ...m,
      reply_to: normalizeReplyTo(m.reply_to),
    })) as unknown as MessageWithMeta[];

    // Fallback para cuando el join PostgREST falla (FK no definida):
    // busca los mensajes padre en una sola query batch.
    const missingReplyIds = [
      ...new Set(
        serverItems
          .filter((m) => m.reply_to_id && !m.reply_to)
          .map((m) => m.reply_to_id as string)
      ),
    ];
    if (missingReplyIds.length > 0) {
      const { data: parents } = await supabase
        .from('messages')
        .select('id,body,type,deleted_at,sender:profiles!messages_sender_id_fkey(display_name)')
        .in('id', missingReplyIds);
      if (parents) {
        type ParentRow = { id: string; body: string | null; type: string; deleted_at: string | null; sender?: { display_name: string } };
        const parentMap = new Map((parents as unknown as ParentRow[]).map((p) => [p.id, p]));
        serverItems = serverItems.map((m) =>
          m.reply_to_id && !m.reply_to
            ? { ...m, reply_to: (parentMap.get(m.reply_to_id) ?? null) as MessageWithMeta['reply_to'] }
            : m
        ) as MessageWithMeta[];
      }
    }

    upsertMessages(serverItems);
  } catch (err) {
    console.error('[useMessages] fetchPage error:', err);
    // Sin red: servimos el cache local para que el historial siga visible.
    // Excluimos los mensajes de la cola de envío (se mezclan por separado).
    serverItems = getCachedMessages(conversationId, PAGE_SIZE, cursor ?? undefined).filter(
      (m) => !m.local_status
    );
    // Paginación sin red: no tenemos más páginas, avisamos con error solo si
    // el usuario está intentando cargar más mensajes y el cache está vacío.
    if (cursor !== null && serverItems.length === 0) throw err;
    // En la carga inicial: si hay mensajes pendientes en la cola local,
    // los mostramos aunque el cache esté vacío (sin red). Solo lanzamos
    // el error si no hay nada que mostrar.
    if (cursor === null && serverItems.length === 0) {
      const hasPending = getPendingMessages(conversationId).length > 0;
      if (!hasPending) throw err;
    }
  }

  let items = serverItems;
  if (cursor === null) {
    // Merge de la cola offline (pendientes/fallidos) arriba de todo,
    // salvo los que ya llegaron del server (reconciliación por client_id).
    const serverClientIds = new Set(serverItems.map((m) => m.client_id).filter(Boolean));
    const pending = getPendingMessages(conversationId).filter(
      (p) => !serverClientIds.has(p.client_id)
    );
    pending.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    items = [...pending, ...serverItems];
  }

  const lastServer = serverItems[serverItems.length - 1];
  return {
    items,
    nextCursor:
      serverItems.length === PAGE_SIZE && lastServer
        ? { created_at: lastServer.created_at, id: lastServer.id }
        : null,
  };
}

function applyReactionChange(
  conversationId: string,
  reaction: Pick<MessageReaction, 'message_id' | 'user_id' | 'emoji'> & { created_at?: string },
  added: boolean
): void {
  const msg = findMessageInCache(conversationId, reaction.message_id);
  if (!msg) return;
  const current = msg.reactions ?? [];
  const without = current.filter(
    (r) => !(r.user_id === reaction.user_id && r.emoji === reaction.emoji)
  );
  const reactions: MessageReaction[] = added
    ? [
        ...without,
        {
          message_id: reaction.message_id,
          user_id: reaction.user_id,
          emoji: reaction.emoji,
          created_at: reaction.created_at ?? new Date().toISOString(),
        },
      ]
    : without;
  const updated: MessageWithMeta = { ...msg, reactions };
  upsertMessageInQueryCache(conversationId, updated);
  upsertMessages([updated]);
}

async function hydrateAndStore(conversationId: string, messageId: string): Promise<void> {
  const { data, error } = await supabase
    .from('messages')
    .select(MESSAGE_SELECT)
    .eq('id', messageId)
    .single();
  if (error || !data) return;
  const raw = data as unknown as Record<string, unknown>;
  const serverReplyTo = normalizeReplyTo(raw.reply_to);
  const cachedReplyTo = findMessageInCache(conversationId, messageId)?.reply_to ?? null;
  let replyTo = serverReplyTo ?? cachedReplyTo;

  // Fallback: join falló pero hay reply_to_id — buscamos el padre manualmente.
  if (!replyTo && raw.reply_to_id) {
    const { data: parent } = await supabase
      .from('messages')
      .select('id,body,type,deleted_at,sender:profiles!messages_sender_id_fkey(display_name)')
      .eq('id', raw.reply_to_id as string)
      .single();
    if (parent) {
      replyTo = parent as unknown as NonNullable<MessageWithMeta['reply_to']>;
    }
  }

  const full = {
    ...raw,
    reply_to: replyTo,
  } as unknown as MessageWithMeta;
  upsertMessageInQueryCache(conversationId, full);
  upsertMessages([full]);
}

export function useMessages(
  conversationId: string
): UseInfiniteQueryResult<MessagesData, Error> {
  const userId = useSession((s) => s.session?.user.id);
  const focusedRef = useRef(false);

  const query = useInfiniteQuery<
    MessagesPage,
    Error,
    MessagesData,
    readonly ['messages', string],
    MessageCursor | null
  >({
    queryKey: queryKeys.messages(conversationId),
    queryFn: ({ pageParam }) => fetchPage(conversationId, pageParam),
    initialPageParam: null as MessageCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    // Cache sqlite al instante mientras llega la red. En una conversación
    // recién creada (p.ej. primer mensaje enviado desde un perfil) el
    // cache sqlite todavía está vacío, así que sumamos los pendientes de
    // la cola de envío: sin esto, la pantalla mostraba "comienzo de la
    // conversación" un instante antes de que aparezca el mensaje recién
    // mandado, aunque ya estuviera optimísticamente en la cola.
    placeholderData: () => {
      const cached = getCachedMessages(conversationId, PAGE_SIZE);
      const pending = getPendingMessages(conversationId);
      if (cached.length === 0 && pending.length === 0) return undefined;
      const cachedClientIds = new Set(cached.map((m) => m.client_id).filter(Boolean));
      const merged = [...pending.filter((p) => !cachedClientIds.has(p.client_id)), ...cached];
      return {
        pages: [{ items: merged, nextCursor: null }],
        pageParams: [null],
      } satisfies MessagesData;
    },
    staleTime: 3000, // 3s evita re-fetch que pisa ediciones/cambios locales recientes
  });

  // Refetch cuando la pantalla gana foco de navegación (volver atrás, cambiar de tab).
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      void supabase.rpc('mark_delivered', { p_conversation_id: conversationId });
      void queryClient.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
      return () => {
        focusedRef.current = false;
      };
    }, [conversationId])
  );

  // Refetch cuando la app/tab vuelve al primer plano (WebSocket pudo haber perdido eventos).
  useEffect(() => {
    if (Platform.OS === 'web') {
      const onVisible = () => {
        if ((document as Document).visibilityState === 'visible') {
          void queryClient.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
        }
      };
      document.addEventListener('visibilitychange', onVisible);
      return () => document.removeEventListener('visibilitychange', onVisible);
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.messages(conversationId) });
      }
    });
    return () => sub.remove();
  }, [conversationId]);

  // Realtime: mensajes + reacciones de esta conversación.
  useEffect(() => {
    if (!userId) return;
    const channelId = `conv:${conversationId}:${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(channelId)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as Message;
          void hydrateAndStore(conversationId, row.id);
          if (row.sender_id !== userId) {
            void supabase.rpc('mark_delivered', { p_conversation_id: conversationId });
            if (focusedRef.current) {
              void supabase.rpc('mark_read', { p_conversation_id: conversationId });
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as Message;
          void hydrateAndStore(conversationId, row.id);
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'message_reactions' },
        (payload) => {
          const r = payload.new as MessageReaction;
          applyReactionChange(conversationId, r, true);
          void queryClient.invalidateQueries({ queryKey: queryKeys.receipts(conversationId) });
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'message_reactions' },
        (payload) => {
          const r = payload.old as Pick<MessageReaction, 'message_id' | 'user_id' | 'emoji'>;
          if (r.message_id && r.user_id && r.emoji) {
            applyReactionChange(conversationId, r, false);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversation_members',
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: queryKeys.receipts(conversationId) });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, userId]);

  return query;
}

export interface Receipts {
  delivered_until: string | null;
  read_until: string | null;
}

/** Recibos agregados: mínimo delivered/read entre los demás miembros. */
export function useReceipts(conversationId: string): UseQueryResult<Receipts, Error> {
  return useQuery({
    queryKey: queryKeys.receipts(conversationId),
    queryFn: async (): Promise<Receipts> => {
      const { data, error } = await supabase.rpc('get_receipts', {
        p_conversation_id: conversationId,
      });
      if (error) throw new Error(error.message);
      const rows = data as Receipts[] | null;
      return rows?.[0] ?? { delivered_until: null, read_until: null };
    },
    refetchInterval: 15_000,
  });
}
