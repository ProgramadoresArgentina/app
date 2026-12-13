/** Qué tan completo está un perfil (card "Completá tu perfil"). */
import type { Profile } from '@/lib/types';

/** Usuario generado automáticamente al registrarse (ej. u535f3c5480). */
export function isAutoUsername(u: string | undefined | null): boolean {
  return !u || /^u[0-9a-f]{10}$/.test(u);
}

export interface CompletionItem {
  key: 'avatar' | 'username' | 'role' | 'province' | 'bio' | 'cover';
  /** Nombre corto del paso (chip). */
  label: string;
  /** Aclaración cuando falta (ej. el usuario automático actual). */
  hint?: string;
  done: boolean;
  /** Dónde se completa: la bienvenida o Editar perfil. */
  href: '/welcome' | '/settings/edit-profile';
}

export function profileCompletion(p: Profile | null | undefined): { pct: number; items: CompletionItem[]; missing: CompletionItem[] } {
  const items: CompletionItem[] = [
    { key: 'avatar', label: 'Foto', done: !!p?.avatar_key, href: '/settings/edit-profile' },
    {
      key: 'username',
      label: 'Usuario',
      hint: p && isAutoUsername(p.username) ? `Ahora sos @${p.username}, elegí uno tuyo` : undefined,
      done: !!p && !isAutoUsername(p.username),
      href: '/welcome',
    },
    { key: 'role', label: 'Rol', done: !!p?.tech_stack?.[0], href: '/welcome' },
    { key: 'province', label: 'Provincia', done: !!p?.province && p.province !== 'Argentina', href: '/welcome' },
    { key: 'bio', label: 'Bio', done: !!p?.bio?.trim(), href: '/settings/edit-profile' },
    { key: 'cover', label: 'Portada', done: !!p?.cover_key, href: '/settings/edit-profile' },
  ];
  const done = items.filter((i) => i.done).length;
  return { pct: Math.round((done / items.length) * 100), items, missing: items.filter((i) => !i.done) };
}
