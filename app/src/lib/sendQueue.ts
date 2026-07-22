/**
 * Cola de envío con UI optimista, reintentos con backoff e idempotencia
 * por client_id. Los mensajes se insertan al instante en el cache local
 * (sqlite + TanStack) y se procesan en orden FIFO contra Supabase.
 */
import NetInfo from '@react-native-community/netinfo';
import type { InfiniteData } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { create } from 'zustand';

import {
  deleteCachedMessage,
  enqueueOutbox,
  getOutbox,
  getOutboxItem,
  removeOutbox,
  updateOutboxStatus,
  upsertMessages,
  type MessageCursor,
  type OutboxAttachment,
  type OutboxItem,
} from '@/lib/db';
import { assertVideoSize, getUploadUrl, uploadWithProgress } from '@/lib/media';
import { queryClient, queryKeys } from '@/lib/queryClient';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/stores/session';
import { normalizeReplyTo } from '@/lib/types';
import type { Attachment, ChatListItem, Message, MessageType, MessageWithMeta } from '@/lib/types';

// ── Tipos del cache de mensajes (compartidos con useMessages) ──────

export interface MessagesPage {
  items: MessageWithMeta[];
  nextCursor: MessageCursor | null;
}

export type MessagesData = InfiniteData<MessagesPage, MessageCursor | null>;

const MAX_RETRIES = 5;

// ── Progreso de subida (para barras en AttachmentView) ─────────────

interface UploadProgressState {
  /** client_id → fracción 0..1 */
  progress: Record<string, number>;
  setProgress: (clientId: string, fraction: number) => void;
  clearProgress: (clientId: string) => void;
}

export const useUploadProgress = create<UploadProgressState>((set) => ({
  progress: {},
  setProgress: (clientId, fraction) =>
    set((s) => ({ progress: { ...s.progress, [clientId]: fraction } })),
  clearProgress: (clientId) =>
    set((s) => {
      const next = { ...s.progress };
      delete next[clientId];
      return { progress: next };
    }),
}));

const cancelHandles = new Map<string, () => void>();

/** Cancela la subida en curso de un mensaje (queda como failed al reintentar). */
export function cancelUpload(clientId: string): void {
  cancelHandles.get(clientId)?.();
}

// ── Helpers de query cache ─────────────────────────────────────────

/** Inserta/actualiza un mensaje en el cache de TanStack (reconcilia por client_id). */
export function upsertMessageInQueryCache(conversationId: string, rawMsg: MessageWithMeta): void {
  const normalized = normalizeReplyTo(rawMsg.reply_to) as MessageWithMeta['reply_to'];
  const msg: MessageWithMeta = normalized !== rawMsg.reply_to ? { ...rawMsg, reply_to: normalized } : rawMsg;
  queryClient.setQueryData<MessagesData>(queryKeys.messages(conversationId), (old) => {
    if (!old || old.pages.length === 0) {
      return { pages: [{ items: [msg], nextCursor: null }], pageParams: [null] };
    }
    let replaced = false;
    const pages = old.pages.map((page) => ({
      ...page,
      items: page.items.map((m) => {
        const sameId = m.id === msg.id;
        const sameClient =
          !!msg.client_id && (m.id === msg.client_id || m.client_id === msg.client_id);
        if (sameId || sameClient) {
          replaced = true;
          return msg;
        }
        return m;
      }),
    }));
    if (!replaced) {
      const first = pages[0];
      if (first) pages[0] = { ...first, items: [msg, ...first.items] };
    }
    return { ...old, pages };
  });
}

export function removeMessageFromQueryCache(conversationId: string, messageId: string): void {
  queryClient.setQueryData<MessagesData>(queryKeys.messages(conversationId), (old) => {
    if (!old) return old;
    return {
      ...old,
      pages: old.pages.map((p) => ({ ...p, items: p.items.filter((m) => m.id !== messageId) })),
    };
  });
}

/** Busca un mensaje en el cache de TanStack (por id o client_id). */
export function findMessageInCache(
  conversationId: string,
  messageId: string
): MessageWithMeta | undefined {
  const data = queryClient.getQueryData<MessagesData>(queryKeys.messages(conversationId));
  for (const page of data?.pages ?? []) {
    const found = page.items.find((m) => m.id === messageId || m.client_id === messageId);
    if (found) return found;
  }
  return undefined;
}

function setLocalStatus(
  conversationId: string,
  clientId: string,
  status: MessageWithMeta['local_status']
): void {
  const current = findMessageInCache(conversationId, clientId);
  if (!current) return;
  const updated: MessageWithMeta = { ...current, local_status: status };
  upsertMessageInQueryCache(conversationId, updated);
  upsertMessages([updated]);
}

// ── Construcción de mensajes optimistas ────────────────────────────

function buildReplyMeta(
  conversationId: string,
  replyToId: string | null | undefined
): MessageWithMeta['reply_to'] {
  if (!replyToId) return null;
  const target = findMessageInCache(conversationId, replyToId);
  if (!target) return null;
  return {
    id: target.id,
    body: target.body,
    type: target.type,
    deleted_at: target.deleted_at,
    sender: target.sender ? { display_name: target.sender.display_name } : undefined,
  };
}

function buildOptimistic(item: OutboxItem): MessageWithMeta {
  const { profile, session } = useSession.getState();
  const senderId = session?.user.id ?? profile?.id ?? '';
  const attachment = item.attachment;
  const attachments: Attachment[] = attachment
    ? [
        {
          id: item.client_id,
          message_id: item.client_id,
          // Prefijo local: AttachmentView lo muestra desde el archivo local.
          storage_key: `local:${attachment.uri}`,
          mime: attachment.mime,
          bytes: attachment.bytes,
          width: attachment.width ?? null,
          height: attachment.height ?? null,
          duration_ms: attachment.durationMs ?? null,
          original_name: attachment.originalName ?? null,
          waveform: attachment.waveform ?? null,
          created_at: item.created_at,
        },
      ]
    : [];
  return {
    id: item.client_id,
    conversation_id: item.conversation_id,
    sender_id: senderId,
    type: item.type,
    body: item.body,
    reply_to_id: item.reply_to_id,
    forward_of_id: item.forward_of_id,
    mentions: item.mentions,
    mention_all: item.mention_all,
    client_id: item.client_id,
    edited_at: null,
    deleted_at: null,
    deleted_by: null,
    created_at: item.created_at,
    sender: profile
      ? {
          id: profile.id,
          username: profile.username,
          display_name: profile.display_name,
          avatar_key: profile.avatar_key,
          tech_stack: profile.tech_stack ?? [],
          looking_for_work: profile.looking_for_work ?? false,
          province: profile.province ?? '',
        }
      : undefined,
    attachments,
    reactions: [],
    reply_to: buildReplyMeta(item.conversation_id, item.reply_to_id),
    local_status: item.status === 'failed' ? 'failed' : item.status,
  };
}

/** Mensajes pendientes/fallidos de la cola, como MessageWithMeta (para merge). */
export function getPendingMessages(conversationId: string): MessageWithMeta[] {
  return getOutbox(conversationId).map(buildOptimistic);
}

// ── Envío ──────────────────────────────────────────────────────────

interface SendOpts {
  replyToId?: string;
  mentions?: string[];
  mentionAll?: boolean;
  forwardOfId?: string;
  body?: string;
}

function updateChatListWithPending(item: OutboxItem): void {
  const senderId = useSession.getState().session?.user.id;
  if (!senderId) return;
  queryClient.setQueryData<ChatListItem[]>(queryKeys.chats, (old) => {
    if (!old) return old;
    const now = Date.now();
    const updated = old.map((chat) => {
      if (chat.conversation.id !== item.conversation_id) return chat;
      if (
        chat.last_message &&
        new Date(chat.last_message.created_at) >= new Date(item.created_at)
      )
        return chat;
      return {
        ...chat,
        last_message: {
          id: item.client_id,
          body: item.body,
          type: item.type as MessageType,
          sender_id: senderId,
          created_at: item.created_at,
          deleted_at: null,
        },
        conversation: { ...chat.conversation, last_message_at: item.created_at },
      };
    });
    return [...updated].sort((a, b) => {
      const aPinned =
        !!(a.conversation as { pinned_until?: string | null }).pinned_until &&
        new Date((a.conversation as { pinned_until: string }).pinned_until).getTime() > now;
      const bPinned =
        !!(b.conversation as { pinned_until?: string | null }).pinned_until &&
        new Date((b.conversation as { pinned_until: string }).pinned_until).getTime() > now;
      if (aPinned && !bPinned) return -1;
      if (!aPinned && bPinned) return 1;
      return (
        new Date(b.conversation.last_message_at).getTime() -
        new Date(a.conversation.last_message_at).getTime()
      );
    });
  });
}

/**
 * Agrega (o reemplaza) una conversación al tope del cache local de chats.
 * Usado al crear un chat nuevo: sin esto, el primer mensaje no tiene forma
 * de reordenar la lista porque la conversación todavía no está en el cache
 * (updateChatListWithPending solo actualiza entradas existentes) — sin este
 * helper el chat nuevo dependía de que el evento realtime del INSERT llegue
 * y dispare un refetch, lo cual puede tardar o perderse la carrera contra
 * un invalidate prematuro.
 */
export function ensureChatAtTop(item: ChatListItem): void {
  queryClient.setQueryData<ChatListItem[]>(queryKeys.chats, (old) => {
    const rest = (old ?? []).filter((c) => c.conversation.id !== item.conversation.id);
    return [item, ...rest];
  });
}

function enqueueAndFlush(item: OutboxItem): void {
  const optimistic = buildOptimistic(item);
  upsertMessages([optimistic]);
  upsertMessageInQueryCache(item.conversation_id, optimistic);

  if (Platform.OS === 'web') {
    updateChatListWithPending(item);
    void (async () => {
      try {
        const senderId = await ensureSession();
        const { data, error } = await supabase
          .from('messages')
          .insert(buildInsertPayload(item, senderId))
          .select('*')
          .single();
        if (error) {
          console.error('[sendQueue] web send error:', error.message);
          setLocalStatus(item.conversation_id, item.client_id, 'failed');
        } else if (data) {
          const confirmed: MessageWithMeta = {
            ...(data as Message),
            sender: findMessageInCache(item.conversation_id, item.client_id)?.sender,
            attachments: [],
            reactions: [],
            reply_to: buildReplyMeta(item.conversation_id, item.reply_to_id),
            local_status: undefined,
          };
          upsertMessageInQueryCache(item.conversation_id, confirmed);
        }
      } catch (err) {
        console.error('[sendQueue] web send exception:', err);
        setLocalStatus(item.conversation_id, item.client_id, 'failed');
      }
    })();
    return;
  }

  enqueueOutbox(item);
  updateChatListWithPending(item);
  void flushOutbox();
}

/**
 * Envía un mensaje de texto con UI optimista y cola offline.
 * CONTRATO: la importa el módulo de comunidad ("compartir oferta en un chat").
 */
// crypto.randomUUID() requires a secure context (HTTPS/localhost).
// On HTTP LAN (dev), fall back to Math.random-based UUID v4.
function makeClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try { return crypto.randomUUID(); } catch { /* non-secure context */ }
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export async function sendTextMessage(
  conversationId: string,
  body: string,
  opts?: SendOpts
): Promise<void> {
  const trimmed = body.trim();
  if (!trimmed) return;
  enqueueAndFlush({
    client_id: makeClientId(),
    conversation_id: conversationId,
    type: 'text',
    body: trimmed,
    reply_to_id: opts?.replyToId ?? null,
    forward_of_id: opts?.forwardOfId ?? null,
    mentions: opts?.mentions ?? [],
    mention_all: opts?.mentionAll ?? false,
    attachment: null,
    retry_count: 0,
    status: 'pending',
    created_at: new Date().toISOString(),
  });
}

function messageTypeFromMime(mime: string): MessageType {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'file';
}

/** Envía un mensaje con adjunto (imagen/video/audio/archivo). */
export async function sendMediaMessage(
  conversationId: string,
  asset: OutboxAttachment,
  opts?: SendOpts
): Promise<void> {
  if (asset.mime.startsWith('video/')) assertVideoSize(asset.bytes);
  enqueueAndFlush({
    client_id: makeClientId(),
    conversation_id: conversationId,
    type: messageTypeFromMime(asset.mime),
    body: opts?.body ?? null,
    reply_to_id: opts?.replyToId ?? null,
    forward_of_id: opts?.forwardOfId ?? null,
    mentions: opts?.mentions ?? [],
    mention_all: false,
    attachment: asset,
    retry_count: 0,
    status: 'pending',
    created_at: new Date().toISOString(),
  });
}

/**
 * Envía un sticker del tray personal: no se re-sube el archivo, solo se
 * referencia el storage_key que ya está en el tray (asset.reuseStorageKey).
 */
export async function sendStickerMessage(
  conversationId: string,
  sticker: { storageKey: string; mime: string; bytes: number; width?: number; height?: number },
  previewUri: string,
  opts?: SendOpts
): Promise<void> {
  enqueueAndFlush({
    client_id: makeClientId(),
    conversation_id: conversationId,
    type: 'sticker',
    body: null,
    reply_to_id: opts?.replyToId ?? null,
    forward_of_id: null,
    mentions: [],
    mention_all: false,
    attachment: {
      uri: previewUri,
      mime: sticker.mime,
      ext: sticker.mime === 'image/png' ? 'png' : 'jpg',
      bytes: sticker.bytes,
      width: sticker.width,
      height: sticker.height,
      reuseStorageKey: sticker.storageKey,
    },
    retry_count: 0,
    status: 'pending',
    created_at: new Date().toISOString(),
  });
}

// ── Procesamiento de la cola ───────────────────────────────────────

let flushing = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleRetry(delayMs: number): void {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flushOutbox();
  }, delayMs);
}

/** Devuelve el userId, refrescando el token si es necesario. */
async function ensureSession(): Promise<string> {
  const { session, setSession } = useSession.getState();
  if (session?.user?.id) return session.user.id;

  // Intentar recuperar desde el storage interno de Supabase
  const { data: { session: fresh } } = await supabase.auth.getSession();
  if (fresh?.user?.id) {
    setSession(fresh);
    return fresh.user.id;
  }

  // Forzar refresh con el refresh token
  const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
  if (!refreshErr && refreshed.session?.user?.id) {
    setSession(refreshed.session);
    console.log('[sendQueue] Sesión refrescada automáticamente');
    return refreshed.session.user.id;
  }

  throw new Error('Sesión vencida: iniciá sesión de nuevo');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function buildInsertPayload(item: OutboxItem, senderId: string, includeMentionAll = true) {
  const base = {
    conversation_id: item.conversation_id,
    sender_id: senderId,
    type: item.type,
    body: item.body,
    reply_to_id: item.reply_to_id,
    forward_of_id: item.forward_of_id,
    // Strip any non-UUID values (e.g. '__todos__') that should never reach the DB.
    mentions: item.mentions.filter((id) => UUID_RE.test(id)),
    client_id: item.client_id,
  };
  return includeMentionAll ? { ...base, mention_all: item.mention_all } : base;
}

/** Inserta el mensaje en el server, tolerando reintentos (unique client_id). */
async function insertMessageIdempotent(item: OutboxItem): Promise<Message> {
  const senderId = await ensureSession();

  console.log('[sendQueue] Insertando mensaje:', item.client_id, 'tipo:', item.type, 'conv:', item.conversation_id);

  const { data, error } = await supabase
    .from('messages')
    .insert(buildInsertPayload(item, senderId))
    .select('*')
    .single();

  if (!error) {
    console.log('[sendQueue] Mensaje insertado OK, server_id:', (data as Message).id);
    return data as Message;
  }

  console.error('[sendQueue] Error al insertar:', error.code, error.message, 'client_id:', item.client_id);

  // Columna mention_all no existe → migración pendiente, reintentar sin ella
  if (error.message?.includes('mention_all')) {
    console.warn('[sendQueue] Columna mention_all ausente — aplicá migración 20260613000001. Reintentando sin ella...');
    const { data: fallback, error: fallbackErr } = await supabase
      .from('messages')
      .insert(buildInsertPayload(item, senderId, false))
      .select('*')
      .single();
    if (!fallbackErr) {
      console.log('[sendQueue] Mensaje insertado (sin mention_all), server_id:', (fallback as Message).id);
      return fallback as Message;
    }
    throw new Error(fallbackErr.message);
  }

  // Token expirado del lado del servidor → refrescar y reintentar una vez
  const isAuthError =
    error.message?.toLowerCase().includes('jwt') ||
    error.message?.toLowerCase().includes('expired') ||
    (error as { status?: number }).status === 401;
  if (isAuthError) {
    const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
    if (!refreshErr && refreshed.session) {
      useSession.getState().setSession(refreshed.session);
      console.log('[sendQueue] Token refrescado mid-insert, reintentando...');
      const { data: retryData, error: retryErr } = await supabase
        .from('messages')
        .insert(buildInsertPayload(item, refreshed.session.user.id))
        .select('*')
        .single();
      if (!retryErr) return retryData as Message;
    }
    throw new Error('Sesión vencida: iniciá sesión de nuevo');
  }

  // Idempotencia: si ya existe por client_id, lo recuperamos.
  if (error.code === '23505') {
    const { data: existing, error: fetchErr } = await supabase
      .from('messages')
      .select('*')
      .eq('client_id', item.client_id)
      .single();
    if (fetchErr || !existing) {
      throw new Error(fetchErr?.message ?? 'No se pudo recuperar el mensaje enviado');
    }
    console.log('[sendQueue] Recuperado por idempotencia, server_id:', (existing as Message).id);
    return existing as Message;
  }
  throw new Error(error.message);
}

async function uploadAttachment(item: OutboxItem, messageId: string): Promise<Attachment | null> {
  const asset = item.attachment;
  if (!asset) return null;

  // Reintento idempotente: si el attachment ya quedó insertado, no re-subimos.
  const { data: existing } = await supabase
    .from('attachments')
    .select('*')
    .eq('message_id', messageId)
    .maybeSingle();
  if (existing) return existing as Attachment;

  // Stickers: el archivo ya está subido en el tray personal — solo referenciamos
  // ese storage_key en el nuevo mensaje, sin volver a subir bytes.
  if (asset.reuseStorageKey) {
    const { data: inserted, error } = await supabase
      .from('attachments')
      .insert({
        message_id: messageId,
        storage_key: asset.reuseStorageKey,
        mime: asset.mime,
        bytes: asset.bytes,
        width: asset.width ?? null,
        height: asset.height ?? null,
        duration_ms: null,
        original_name: null,
        waveform: null,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return inserted as Attachment;
  }

  const presigned = await getUploadUrl({
    conversation_id: item.conversation_id,
    message_id: messageId,
    mime: asset.mime,
    bytes: asset.bytes,
    ext: asset.ext,
  });

  const handle = uploadWithProgress(presigned.upload_url, asset.uri, asset.mime, (fraction) =>
    useUploadProgress.getState().setProgress(item.client_id, fraction)
  );
  cancelHandles.set(item.client_id, handle.cancel);
  try {
    await handle.promise;
  } finally {
    cancelHandles.delete(item.client_id);
    useUploadProgress.getState().clearProgress(item.client_id);
  }

  const { data: inserted, error } = await supabase
    .from('attachments')
    .insert({
      message_id: messageId,
      storage_key: presigned.storage_key,
      mime: asset.mime,
      bytes: asset.bytes,
      width: asset.width ?? null,
      height: asset.height ?? null,
      duration_ms: asset.durationMs ?? null,
      original_name: asset.originalName ?? null,
      waveform: asset.waveform ?? null,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return inserted as Attachment;
}

/** @returns true si la cola puede seguir; false si hay que cortar y reintentar. */
async function processItem(item: OutboxItem): Promise<boolean> {
  console.log('[sendQueue] Procesando item:', item.client_id, 'intento:', item.retry_count + 1, '/', MAX_RETRIES);
  updateOutboxStatus(item.client_id, 'sending', item.retry_count);
  setLocalStatus(item.conversation_id, item.client_id, 'sending');

  try {
    const serverMsg = await insertMessageIdempotent(item);
    const attachment = item.attachment ? await uploadAttachment(item, serverMsg.id) : null;

    const optimistic = findMessageInCache(item.conversation_id, item.client_id);
    const confirmed: MessageWithMeta = {
      ...serverMsg,
      sender: optimistic?.sender,
      attachments: attachment ? [attachment] : [],
      reactions: [],
      reply_to: optimistic?.reply_to ?? null,
      local_status: undefined,
    };

    removeOutbox(item.client_id);
    upsertMessages([confirmed]);
    upsertMessageInQueryCache(item.conversation_id, confirmed);
    console.log('[sendQueue] ✅ Mensaje enviado:', serverMsg.id);
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const retry = item.retry_count + 1;
    console.error('[sendQueue] ❌ Fallo intento', retry, ':', msg);

    // Errores permanentes: no reintentar, fallar de inmediato
    // Nota: errores de schema cache son transitorios (PostgREST recarga solo), NO son permanentes
    const isPermanent =
      msg.includes('relation') ||
      msg.includes('does not exist') ||
      msg.includes('Sesión vencida');
    if (isPermanent || retry >= MAX_RETRIES) {
      updateOutboxStatus(item.client_id, 'failed', retry);
      setLocalStatus(item.conversation_id, item.client_id, 'failed');
      console.error('[sendQueue] 💀 Mensaje marcado como FAILED definitivamente:', item.client_id, '| motivo:', msg);
      return true;
    }

    updateOutboxStatus(item.client_id, 'pending', retry);
    setLocalStatus(item.conversation_id, item.client_id, 'pending');
    const delay = Math.min(2 ** retry * 1000, 30_000);
    console.log('[sendQueue] Reintentando en', delay / 1000, 's...');
    scheduleRetry(delay);
    return false;
  }
}

/** Procesa la cola en orden FIFO. Seguro de llamar repetidamente. */
export async function flushOutbox(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const items = getOutbox().filter((i) => i.status !== 'failed');
    for (const item of items) {
      const proceed = await processItem(item);
      if (!proceed) break;
    }
  } finally {
    flushing = false;
  }
}

/** Reintenta un mensaje marcado como failed. */
export function retryMessage(clientId: string): void {
  const item = getOutboxItem(clientId);
  if (!item) return;
  updateOutboxStatus(clientId, 'pending', 0);
  setLocalStatus(item.conversation_id, clientId, 'pending');
  void flushOutbox();
}

/** Descarta definitivamente un mensaje failed. */
export function deleteFailed(clientId: string): void {
  const item = getOutboxItem(clientId);
  removeOutbox(clientId);
  deleteCachedMessage(clientId);
  if (item) removeMessageFromQueryCache(item.conversation_id, clientId);
}

// ── Conectividad ───────────────────────────────────────────────────

let netInfoInitialized = false;

/** Suscribe NetInfo: al volver online, vacía la cola. Llamar una vez tras login. */
export function initSendQueue(): void {
  if (netInfoInitialized) return;
  netInfoInitialized = true;
  NetInfo.addEventListener((state) => {
    if (state.isConnected) void flushOutbox();
  });
}
