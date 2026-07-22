/**
 * Helpers puros de la lista de chats: título, preview del último mensaje
 * y opciones de silenciar/fijar. Compartidos entre la pantalla y sus
 * componentes (ChatRow, ChatActionSheet).
 */
import type { ChatListItem } from '@/lib/types';

export const TYPE_PREVIEW: Record<string, string> = {
  image: '📷 Foto',
  video: '🎬 Video',
  audio: '🎙 Nota de voz',
  file: '📎 Archivo',
  sticker: '🎨 Sticker',
};

export const MUTE_OPTIONS = [
  { label: '8 horas', ms: 8 * 60 * 60 * 1000 },
  { label: '1 semana', ms: 7 * 24 * 60 * 60 * 1000 },
  { label: 'Siempre', ms: 100 * 365 * 24 * 60 * 60 * 1000 },
] as const;

export const PIN_OPTIONS = [
  { label: '24 horas', ms: 24 * 60 * 60 * 1000 },
  { label: '7 días', ms: 7 * 24 * 60 * 60 * 1000 },
  { label: '1 mes', ms: 30 * 24 * 60 * 60 * 1000 },
] as const;

export const GROUP_TYPES = ['group', 'channel', 'topic_space'];

export function isGroupChat(item: ChatListItem): boolean {
  return GROUP_TYPES.includes(item.conversation.type);
}

export function isMutedChat(item: ChatListItem): boolean {
  return !!item.membership.muted_until && new Date(item.membership.muted_until) > new Date();
}

export function isPinnedChat(item: ChatListItem): boolean {
  return (
    !!item.conversation.pinned_until &&
    new Date(item.conversation.pinned_until).getTime() > Date.now()
  );
}

export function chatTitle(item: ChatListItem): string {
  return item.conversation.type === 'dm'
    ? (item.other_member?.display_name ?? 'Usuario')
    : (item.conversation.title ?? 'Grupo');
}

export function chatPreview(item: ChatListItem, userId: string): string {
  const m = item.last_message;
  if (!m) return 'Sin mensajes todavía';
  if (m.deleted_at) return 'Mensaje eliminado';
  if (m.type === 'system') return m.body ?? 'Mensaje del sistema';
  const isOwn = m.sender_id === userId;
  const isDm = item.conversation.type === 'dm';
  const prefix = !isOwn && !isDm && m.sender_name ? `${m.sender_name}: ` : '';
  return prefix + (m.body ?? TYPE_PREVIEW[m.type] ?? 'Mensaje');
}
