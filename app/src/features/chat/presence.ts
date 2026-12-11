/**
 * Presencia (online) y "está escribiendo…" sobre canales Realtime.
 * - usePresence: Presence trackeando user_id (respeta show_presence).
 * - useTyping: Broadcast con throttle de 2s y expiración a los 4s.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';

const TYPING_THROTTLE_MS = 2000;
const TYPING_EXPIRE_MS = 4000;

/**
 * Set de user_ids online en un canal de presencia.
 * Usá 'global' para el indicador de la lista de chats, o un
 * conversationId para presencia por conversación.
 */
export function usePresence(scope: string | 'global'): Set<string> {
  const userId = useSession((s) => s.session?.user.id);
  const showPresence = useSession((s) => s.profile?.show_presence ?? false);
  const [online, setOnline] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!userId) return;
    const topic = `presence:${scope}`;
    // Defensivo: un remount rápido (deep link desde notificación en cold
    // start, doble navegación) puede disparar este efecto de nuevo antes de
    // que el removeChannel async del montaje anterior termine, y el cliente
    // de realtime tira error al intentar resuscribir el mismo topic. Si
    // queda un canal viejo con este topic, lo sacamos primero.
    for (const stale of supabase.getChannels()) {
      if (stale.topic === topic || stale.topic === `realtime:${topic}`) {
        void supabase.removeChannel(stale);
      }
    }
    const channel = supabase.channel(topic, {
      config: { presence: { key: userId } },
    });

    channel.on('presence', { event: 'sync' }, () => {
      setOnline(new Set(Object.keys(channel.presenceState())));
    });

    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED' && showPresence) {
        void channel.track({ user_id: userId, at: new Date().toISOString() });
      }
    });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [scope, userId, showPresence]);

  return online;
}

interface TypingEvent {
  user_id: string;
  name: string;
  /** Opcional: clientes viejos no lo mandan. */
  avatar_key?: string | null;
}

/** Alguien que está escribiendo (nunca yo). */
export interface Typer {
  id: string;
  name: string;
  avatarKey: string | null;
}

export interface TypingState {
  /** Nombres de quienes están escribiendo (sin incluirme). */
  typingNames: string[];
  /** Llamar en cada keystroke; emite con throttle de 2s. */
  notifyTyping: () => void;
}

/**
 * Un solo canal `typing:{id}` por conversación, compartido con conteo de
 * referencias: la burbuja del Muro y el chat abierto escuchan la misma
 * conversación a la vez, y el cliente de realtime devuelve el canal existente
 * para un topic repetido (suscribirlo dos veces tira error y sacarlo desde un
 * lado mataba al otro).
 */
interface TypingEntry {
  channel: RealtimeChannel;
  typers: Map<string, Typer & { expires: number }>;
  subs: Set<() => void>;
  refs: number;
  timer: ReturnType<typeof setInterval>;
}

const typingRegistry = new Map<string, TypingEntry>();

function acquireTyping(conversationId: string, userId: string): TypingEntry {
  const existing = typingRegistry.get(conversationId);
  if (existing) {
    existing.refs += 1;
    return existing;
  }
  const channel = supabase.channel(`typing:${conversationId}`, {
    config: { broadcast: { self: false } },
  });
  const entry: TypingEntry = {
    channel,
    typers: new Map(),
    subs: new Set(),
    refs: 1,
    // Expiración: barrido liviano cada segundo.
    timer: setInterval(() => {
      const now = Date.now();
      let changed = false;
      const next = new Map(entry.typers);
      for (const [key, value] of next) {
        if (value.expires <= now) {
          next.delete(key);
          changed = true;
        }
      }
      if (changed) {
        entry.typers = next;
        entry.subs.forEach((fn) => fn());
      }
    }, 1000),
  };
  channel.on('broadcast', { event: 'typing' }, (msg) => {
    const ev = msg.payload as TypingEvent;
    if (!ev.user_id || ev.user_id === userId) return;
    const next = new Map(entry.typers);
    next.set(ev.user_id, {
      id: ev.user_id,
      name: ev.name,
      avatarKey: ev.avatar_key ?? null,
      expires: Date.now() + TYPING_EXPIRE_MS,
    });
    entry.typers = next;
    entry.subs.forEach((fn) => fn());
  });
  channel.subscribe();
  typingRegistry.set(conversationId, entry);
  return entry;
}

function releaseTyping(conversationId: string) {
  const entry = typingRegistry.get(conversationId);
  if (!entry) return;
  entry.refs -= 1;
  if (entry.refs > 0) return;
  clearInterval(entry.timer);
  typingRegistry.delete(conversationId);
  void supabase.removeChannel(entry.channel);
}

/** Quiénes escriben en la conversación + el canal compartido (para emitir). */
function useTypingEntry(conversationId: string) {
  const userId = useSession((s) => s.session?.user.id);
  const [typers, setTypers] = useState<Typer[]>([]);
  const entryRef = useRef<TypingEntry | null>(null);

  useEffect(() => {
    if (!userId) return;
    const entry = acquireTyping(conversationId, userId);
    entryRef.current = entry;
    const sync = () =>
      setTypers(Array.from(entry.typers.values()).map(({ id, name, avatarKey }) => ({ id, name, avatarKey })));
    entry.subs.add(sync);
    sync();
    return () => {
      entry.subs.delete(sync);
      entryRef.current = null;
      releaseTyping(conversationId);
    };
  }, [conversationId, userId]);

  return { typers, entryRef, userId };
}

/** Solo escucha, con avatar: burbujas del Muro. */
export function useTypingUsers(conversationId: string): Typer[] {
  return useTypingEntry(conversationId).typers;
}

/** Solo escucha — sin notifyTyping. Ideal para la lista de chats. */
export function useTypingListener(conversationId: string): string[] {
  const { typers } = useTypingEntry(conversationId);
  return typers.map((t) => t.name);
}

export function useTyping(conversationId: string): TypingState {
  const { typers, entryRef, userId } = useTypingEntry(conversationId);
  const displayName = useSession((s) => s.profile?.display_name ?? '');
  const avatarKey = useSession((s) => s.profile?.avatar_key ?? null);
  const lastSentRef = useRef(0);

  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastSentRef.current < TYPING_THROTTLE_MS) return;
    lastSentRef.current = now;
    if (!userId || !entryRef.current) return;
    void entryRef.current.channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { user_id: userId, name: displayName, avatar_key: avatarKey } satisfies TypingEvent,
    });
  }, [userId, displayName, avatarKey, entryRef]);

  return {
    typingNames: typers.map((t) => t.name),
    notifyTyping,
  };
}
