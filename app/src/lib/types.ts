/**
 * Tipos de dominio espejando el esquema de Postgres
 * (supabase/migrations/20260610000001_schema.sql).
 */

export type ConversationType = 'dm' | 'group' | 'channel' | 'topic_space';
export type MemberRole = 'owner' | 'admin' | 'moderator' | 'member';
export type MessageType = 'text' | 'image' | 'video' | 'audio' | 'file' | 'system' | 'sticker';
export type NotifLevel = 'all' | 'mentions' | 'none';
export type ReportStatus = 'open' | 'resolved' | 'dismissed';
export type JobModality = 'remote' | 'hybrid' | 'onsite';
export type JobSeniority = 'junior' | 'semi_senior' | 'senior' | 'lead';

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_key: string | null;
  /** Foto de portada del perfil (avatars/{uid}/...). */
  cover_key?: string | null;
  bio: string | null;
  tech_stack: string[];
  province: string;
  looking_for_work: boolean;
  website: string | null;
  is_global_admin: boolean;
  show_presence: boolean;
  push_preview: boolean;
  job_skill_ids: number[];
  last_seen_at: string | null;
  created_at: string;
  /** Suscriptor (crear grupos). Solo lo cambia el sistema. */
  is_subscriber?: boolean;
  /** Cuándo completó (o salteó) la bienvenida; null = mostrarla. */
  onboarded_at?: string | null;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  title: string | null;
  description: string | null;
  avatar_key: string | null;
  created_by: string | null;
  is_public: boolean;
  is_mandatory: boolean;
  requires_approval: boolean;
  pinned_until: string | null;
  topic: string | null;
  invite_code: string | null;
  pinned_message_id: string | null;
  pinned_message_expires_at: string | null;
  last_message_at: string;
  created_at: string;
}

export interface ConversationMember {
  conversation_id: string;
  user_id: string;
  role: MemberRole;
  joined_at: string;
  last_delivered_at: string;
  last_read_at: string;
  unread_count: number;
  muted_until: string | null;
  notif_level: NotifLevel;
  mod_muted_until: string | null;
  mentioned: boolean;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  type: MessageType;
  body: string | null;
  reply_to_id: string | null;
  forward_of_id: string | null;
  mentions: string[];
  mention_all: boolean;
  client_id: string | null;
  edited_at: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
}

export interface MessageReaction {
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface Attachment {
  id: string;
  message_id: string;
  storage_key: string;
  mime: string;
  bytes: number;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  original_name: string | null;
  waveform: number[] | null;
  created_at: string;
}

export interface Job {
  id: string;
  posted_by: string;
  title: string;
  company: string;
  description: string;
  seniority: JobSeniority;
  stack: string[];
  modality: JobModality;
  location: string | null;
  salary_range: string | null;
  apply_url: string | null;
  apply_email: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Event {
  id: string;
  created_by: string;
  title: string;
  description: string | null;
  location: string | null;
  link: string | null;
  province: string | null;
  cover_key: string | null;
  is_online: boolean;
  starts_at: string;
  ends_at: string | null;
  created_at: string;
}

export interface EventRsvp {
  event_id: string;
  user_id: string;
  status: 'going' | 'maybe' | 'not_going';
  notify: boolean;
  created_at: string;
}

export interface Report {
  id: string;
  reporter_id: string;
  target_user_id: string | null;
  message_id: string | null;
  conversation_id: string | null;
  reason: string;
  status: ReportStatus;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

/** Normaliza reply_to desde PostgREST: [], {}, objetos sin id → null. */
export function normalizeReplyTo<T extends { id?: unknown }>(v: unknown): T | null {
  if (!v) return null;
  if (Array.isArray(v)) {
    const first = v[0];
    return first && typeof first === 'object' && 'id' in first && (first as Record<string, unknown>).id ? first as T : null;
  }
  if (typeof v === 'object' && 'id' in v && (v as Record<string, unknown>).id) return v as T;
  return null;
}

/** Mensaje hidratado para la UI (joins del cliente). */
export interface MessageWithMeta extends Message {
  sender?: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key' | 'tech_stack' | 'looking_for_work' | 'province'>;
  attachments?: Attachment[];
  reactions?: MessageReaction[];
  reply_to?: (Pick<Message, 'id' | 'body' | 'type' | 'deleted_at'> & {
    sender?: Pick<Profile, 'display_name'>;
  }) | null;
  /** Estado local de la cola de envío (UI optimista). */
  local_status?: 'pending' | 'sending' | 'failed';
}

/** Fila del listado de chats. */
export interface ChatListItem {
  conversation: Conversation;
  membership: Pick<ConversationMember, 'role' | 'unread_count' | 'muted_until' | 'last_read_at' | 'notif_level' | 'mentioned'>;
  last_message: (Pick<Message, 'id' | 'body' | 'type' | 'sender_id' | 'created_at' | 'deleted_at'> & {
    sender_name?: string;
  }) | null;
  /** En DMs: el otro participante. */
  other_member?: Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_key' | 'last_seen_at' | 'show_presence'>;
  /** En DMs: cuándo el otro participante leyó por última vez (para receipts). */
  other_member_last_read_at?: string | null;
}

export interface SearchMessageResult {
  message_id: string;
  conversation_id: string;
  conversation_title: string | null;
  conversation_type: ConversationType;
  sender_id: string;
  sender_name: string;
  body: string;
  created_at: string;
  rank: number;
}
