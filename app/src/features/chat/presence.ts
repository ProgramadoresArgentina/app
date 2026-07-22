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
}

export interface TypingState {
  /** Nombres de quienes están escribiendo (sin incluirme). */
  typingNames: string[];
  /** Llamar en cada keystroke; emite con throttle de 2s. */
  notifyTyping: () => void;
}

/** Solo escucha — sin notifyTyping. Ideal para la lista de chats. */
export function useTypingListener(conversationId: string): string[] {
  const userId = useSession((s) => s.session?.user.id);
  const [typing, setTyping] = useState<Map<string, { name: string; expires: number }>>(new Map());

  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`typing:${conversationId}`, {
      config: { broadcast: { self: false } },
    });
    channel.on('broadcast', { event: 'typing' }, (msg) => {
      const ev = msg.payload as TypingEvent;
      if (!ev.user_id || ev.user_id === userId) return;
      setTyping((prev) => {
        const next = new Map(prev);
        next.set(ev.user_id, { name: ev.name, expires: Date.now() + TYPING_EXPIRE_MS });
        return next;
      });
    });
    channel.subscribe();

    const interval = setInterval(() => {
      setTyping((prev) => {
        const now = Date.now();
        let changed = false;
        const next = new Map(prev);
        for (const [key, value] of next) {
          if (value.expires <= now) { next.delete(key); changed = true; }
        }
        return changed ? next : prev;
      });
    }, 1000);

    return () => {
      clearInterval(interval);
      void supabase.removeChannel(channel);
    };
  }, [conversationId, userId]);

  return Array.from(typing.values()).map((t) => t.name);
}

export function useTyping(conversationId: string): TypingState {
  const userId = useSession((s) => s.session?.user.id);
  const displayName = useSession((s) => s.profile?.display_name ?? '');
  const [typing, setTyping] = useState<Map<string, { name: string; expires: number }>>(new Map());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastSentRef = useRef(0);

  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`typing:${conversationId}`, {
      config: { broadcast: { self: false } },
    });
    channel.on('broadcast', { event: 'typing' }, (msg) => {
      const ev = msg.payload as TypingEvent;
      if (!ev.user_id || ev.user_id === userId) return;
      setTyping((prev) => {
        const next = new Map(prev);
        next.set(ev.user_id, { name: ev.name, expires: Date.now() + TYPING_EXPIRE_MS });
        return next;
      });
    });
    channel.subscribe();
    channelRef.current = channel;

    // Expiración: barrido liviano cada segundo.
    const interval = setInterval(() => {
      setTyping((prev) => {
        const now = Date.now();
        let changed = false;
        const next = new Map(prev);
        for (const [key, value] of next) {
          if (value.expires <= now) {
            next.delete(key);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);

    return () => {
      clearInterval(interval);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [conversationId, userId]);

  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastSentRef.current < TYPING_THROTTLE_MS) return;
    lastSentRef.current = now;
    if (!userId || !channelRef.current) return;
    void channelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { user_id: userId, name: displayName } satisfies TypingEvent,
    });
  }, [userId, displayName]);

  return {
    typingNames: Array.from(typing.values()).map((t) => t.name),
    notifyTyping,
  };
}
