/**
 * Posts del Muro "vistos": un post cuenta como visto apenas aparece en
 * pantalla (al menos la mitad visible), no hace falta abrirlo. Se guarda en
 * el dispositivo (expo-sqlite kv-store) y alimenta los badges de no vistos
 * de los tabs Siguiendo (azul) / Todos (naranja).
 *
 * El seguimiento es por measureInWindow: cada item del feed se registra con
 * su View y la pantalla llama checkSeenVisibility() al scrollear.
 */
import { Dimensions, Platform, type ViewInstance } from 'react-native';
import { create } from 'zustand';
import { useQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';

const KEY = 'wall_seen_v1';
const MAX_KEEP = 1500;

type KV = { getItemSync(k: string): string | null; setItemSync(k: string, v: string): void };
let kv: KV | null = null;
if (Platform.OS !== 'web') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    kv = require('expo-sqlite/kv-store').default as KV;
  } catch {
    kv = null;
  }
}

function load(): string[] {
  try {
    const raw = kv?.getItemSync(KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

interface SeenState {
  seen: Set<string>;
  markSeen: (ids: string[]) => void;
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export const useSeenPosts = create<SeenState>((set, get) => ({
  seen: new Set(load()),
  markSeen: (ids) => {
    const cur = get().seen;
    const fresh = ids.filter((id) => !cur.has(id));
    if (fresh.length === 0) return;
    const next = new Set(cur);
    for (const id of fresh) next.add(id);
    set({ seen: next });
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      const list = [...get().seen].slice(-MAX_KEEP);
      try {
        kv?.setItemSync(KEY, JSON.stringify(list));
      } catch {
        // Sin persistencia: el badge se recalcula en la próxima sesión.
      }
    }, 800);
  },
}));

// ── Seguimiento de visibilidad ─────────────────────────────────────

const targets = new Map<string, ViewInstance>();
let enabled = false;
let lastCheck = 0;
let bottomInset = 0;

export function registerSeenTarget(id: string, node: ViewInstance | null) {
  if (node) targets.set(id, node);
  else targets.delete(id);
}

/** Solo se mide con la pantalla del Muro enfocada. */
export function setSeenTracking(on: boolean, bottomSpace = 0) {
  enabled = on;
  bottomInset = bottomSpace;
  if (on) checkSeenVisibility(true);
}

export function checkSeenVisibility(force = false) {
  if (!enabled) return;
  const t = Date.now();
  if (!force && t - lastCheck < 250) return;
  lastCheck = t;
  const winH = Dimensions.get('window').height - bottomInset;
  const { seen, markSeen } = useSeenPosts.getState();
  targets.forEach((node, id) => {
    if (seen.has(id)) return;
    node.measureInWindow((_x, y, _w, h) => {
      if (!h) return;
      const visible = Math.min(y + h, winH) - Math.max(y, 0);
      if (visible >= Math.min(h, 240) * 0.5) markSeen([id]);
    });
  });
}

// ── Conteo de no vistos ────────────────────────────────────────────

/** Posts recientes (14 días) para contar los no vistos por tab. */
export function useUnseenCounts(followingIds: string[] | undefined) {
  const me = useSession((s) => s.session?.user.id);
  const seen = useSeenPosts((s) => s.seen);
  const recent = useQuery({
    queryKey: ['wall', 'recent-ids'],
    enabled: !!me,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async (): Promise<{ id: string; author_id: string }[]> => {
      const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
      const { data, error } = await supabase
        .from('wall_posts')
        .select('id, author_id')
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) throw new Error(error.message);
      return (data ?? []) as { id: string; author_id: string }[];
    },
  });
  const following = new Set(followingIds ?? []);
  let all = 0;
  let follow = 0;
  for (const p of recent.data ?? []) {
    if (p.author_id === me || seen.has(p.id)) continue;
    all++;
    if (following.has(p.author_id)) follow++;
  }
  return { all, following: follow };
}
