/**
 * Cache offline con expo-sqlite (API moderna, sincrónica).
 *
 * - cached_messages: espejo local de MessageWithMeta serializado, por
 *   conversación, para mostrar historial al instante sin red.
 * - outbox: cola de envío pendiente (texto y media) con reintentos.
 */
import { Platform } from 'react-native';
import { openDatabaseSync } from 'expo-sqlite';
import { normalizeReplyTo } from '@/lib/types';
import type { ChatListItem, MessageType, MessageWithMeta } from '@/lib/types';

export interface MessageCursor {
  created_at: string;
  id: string;
}

export interface OutboxAttachment {
  uri: string;
  mime: string;
  ext: string;
  bytes: number;
  width?: number;
  height?: number;
  durationMs?: number;
  originalName?: string;
  waveform?: number[];
  /** Stickers: storage_key ya subido al tray personal — no re-subir el archivo. */
  reuseStorageKey?: string;
}

export type OutboxStatus = 'pending' | 'sending' | 'failed';

export interface OutboxItem {
  client_id: string;
  conversation_id: string;
  type: MessageType;
  body: string | null;
  reply_to_id: string | null;
  forward_of_id: string | null;
  mentions: string[];
  mention_all: boolean;
  attachment: OutboxAttachment | null;
  retry_count: number;
  status: OutboxStatus;
  created_at: string;
}

// Web: SQLite sync workers require SharedArrayBuffer + Atomics which can be
// unreliable in some headless environments; the offline cache is mobile-only.
const IS_WEB = Platform.OS === 'web';

const db = IS_WEB ? null : openDatabaseSync('pa-cache.db');

if (db) db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS cached_chats (
    user_id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cached_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    client_id TEXT,
    payload TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS cached_messages_conv_idx
    ON cached_messages (conversation_id, created_at DESC, id DESC);
  CREATE TABLE IF NOT EXISTS outbox (
    client_id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    type TEXT NOT NULL,
    body TEXT,
    reply_to_id TEXT,
    forward_of_id TEXT,
    mentions TEXT NOT NULL DEFAULT '[]',
    mention_all INTEGER NOT NULL DEFAULT 0,
    attachment TEXT,
    retry_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  );
`);

// Migración para instalaciones existentes: agrega mention_all si no existe
try { db?.execSync('ALTER TABLE outbox ADD COLUMN mention_all INTEGER NOT NULL DEFAULT 0'); } catch {}

interface CachedRow {
  payload: string;
}

interface OutboxRow {
  client_id: string;
  conversation_id: string;
  type: string;
  body: string | null;
  reply_to_id: string | null;
  forward_of_id: string | null;
  mentions: string;
  mention_all: number;
  attachment: string | null;
  retry_count: number;
  status: string;
  created_at: string;
}

/** Inserta o actualiza mensajes en el espejo local. */
export function upsertMessages(messages: MessageWithMeta[]): void {
  if (!db || messages.length === 0) return;
  db.withTransactionSync(() => {
    for (const raw of messages) {
      const cleanReplyTo = normalizeReplyTo(raw.reply_to) as MessageWithMeta['reply_to'];
      const m: MessageWithMeta = cleanReplyTo !== raw.reply_to ? { ...raw, reply_to: cleanReplyTo } : raw;
      if (m.client_id && m.client_id !== m.id) {
        db.runSync('DELETE FROM cached_messages WHERE id = ?', [m.client_id]);
      }
      db.runSync(
        `INSERT INTO cached_messages (id, conversation_id, created_at, client_id, payload)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           created_at = excluded.created_at,
           client_id = excluded.client_id,
           payload = excluded.payload`,
        [m.id, m.conversation_id, m.created_at, m.client_id, JSON.stringify(m)]
      );
    }
  });
}

export function deleteCachedMessage(id: string): void {
  db?.runSync('DELETE FROM cached_messages WHERE id = ?', [id]);
}

/** Lee mensajes cacheados, más nuevos primero, con cursor opcional. */
export function getCachedMessages(
  conversationId: string,
  limit: number,
  beforeCursor?: MessageCursor
): MessageWithMeta[] {
  if (!db) return [];
  const rows = beforeCursor
    ? db.getAllSync<CachedRow>(
        `SELECT payload FROM cached_messages
         WHERE conversation_id = ?
           AND (created_at < ? OR (created_at = ? AND id < ?))
         ORDER BY created_at DESC, id DESC LIMIT ?`,
        [conversationId, beforeCursor.created_at, beforeCursor.created_at, beforeCursor.id, limit]
      )
    : db.getAllSync<CachedRow>(
        `SELECT payload FROM cached_messages
         WHERE conversation_id = ?
         ORDER BY created_at DESC, id DESC LIMIT ?`,
        [conversationId, limit]
      );
  const out: MessageWithMeta[] = [];
  for (const row of rows) {
    try {
      const m = JSON.parse(row.payload) as MessageWithMeta;
      m.reply_to = normalizeReplyTo(m.reply_to) as MessageWithMeta['reply_to'];
      out.push(m);
    } catch {
      // payload corrupto: lo ignoramos
    }
  }
  return out;
}

export function enqueueOutbox(item: OutboxItem): void {
  if (!db) return;
  db.runSync(
    `INSERT OR REPLACE INTO outbox
       (client_id, conversation_id, type, body, reply_to_id, forward_of_id,
        mentions, mention_all, attachment, retry_count, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.client_id,
      item.conversation_id,
      item.type,
      item.body,
      item.reply_to_id,
      item.forward_of_id,
      JSON.stringify(item.mentions),
      item.mention_all ? 1 : 0,
      item.attachment ? JSON.stringify(item.attachment) : null,
      item.retry_count,
      item.status,
      item.created_at,
    ]
  );
}

function rowToItem(row: OutboxRow): OutboxItem {
  let mentions: string[] = [];
  let attachment: OutboxAttachment | null = null;
  try {
    mentions = JSON.parse(row.mentions) as string[];
  } catch {
    mentions = [];
  }
  if (row.attachment) {
    try {
      attachment = JSON.parse(row.attachment) as OutboxAttachment;
    } catch {
      attachment = null;
    }
  }
  return {
    client_id: row.client_id,
    conversation_id: row.conversation_id,
    type: row.type as MessageType,
    body: row.body,
    reply_to_id: row.reply_to_id,
    forward_of_id: row.forward_of_id,
    mentions,
    mention_all: !!row.mention_all,
    attachment,
    retry_count: row.retry_count,
    status: row.status as OutboxStatus,
    created_at: row.created_at,
  };
}

/** Toda la cola en orden FIFO. */
export function getOutbox(conversationId?: string): OutboxItem[] {
  if (!db) return [];
  const rows = conversationId
    ? db.getAllSync<OutboxRow>(
        'SELECT * FROM outbox WHERE conversation_id = ? ORDER BY created_at ASC',
        [conversationId]
      )
    : db.getAllSync<OutboxRow>('SELECT * FROM outbox ORDER BY created_at ASC');
  return rows.map(rowToItem);
}

export function getOutboxItem(clientId: string): OutboxItem | null {
  if (!db) return null;
  const row = db.getFirstSync<OutboxRow>('SELECT * FROM outbox WHERE client_id = ?', [clientId]);
  return row ? rowToItem(row) : null;
}

export function updateOutboxStatus(
  clientId: string,
  status: OutboxStatus,
  retryCount?: number
): void {
  if (!db) return;
  if (retryCount !== undefined) {
    db.runSync('UPDATE outbox SET status = ?, retry_count = ? WHERE client_id = ?', [
      status,
      retryCount,
      clientId,
    ]);
  } else {
    db.runSync('UPDATE outbox SET status = ? WHERE client_id = ?', [status, clientId]);
  }
}

export function removeOutbox(clientId: string): void {
  db?.runSync('DELETE FROM outbox WHERE client_id = ?', [clientId]);
}

/** Lee la lista de chats cacheada para un usuario. */
export function getCachedChats(userId: string): ChatListItem[] {
  if (!db) return [];
  const row = db.getFirstSync<{ payload: string }>(
    'SELECT payload FROM cached_chats WHERE user_id = ?',
    [userId]
  );
  if (!row) return [];
  try {
    return JSON.parse(row.payload) as ChatListItem[];
  } catch {
    return [];
  }
}

/** Guarda la lista de chats en el cache local. */
export function upsertChatsList(userId: string, items: ChatListItem[]): void {
  if (!db) return;
  db.runSync(
    `INSERT INTO cached_chats (user_id, payload, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
    [userId, JSON.stringify(items), new Date().toISOString()]
  );
}

/** Borra todo el cache local (logout). */
export function clearAll(): void {
  if (!db) return;
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM cached_messages');
    db.runSync('DELETE FROM cached_chats');
    db.runSync('DELETE FROM outbox');
  });
}
