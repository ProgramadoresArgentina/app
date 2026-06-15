-- ════════════════════════════════════════════════════════════════
-- Programadores Argentina — Esquema base
-- ════════════════════════════════════════════════════════════════

create extension if not exists citext;
create extension if not exists pg_trgm;

-- ── Enums ──────────────────────────────────────────────────────
create type conversation_type as enum ('dm', 'group', 'channel', 'topic_space');
create type member_role as enum ('owner', 'admin', 'moderator', 'member');
create type message_type as enum ('text', 'image', 'video', 'audio', 'file', 'system');
create type notif_level as enum ('all', 'mentions', 'none');
create type report_status as enum ('open', 'resolved', 'dismissed');
create type job_modality as enum ('remote', 'hybrid', 'onsite');
create type job_seniority as enum ('junior', 'semi_senior', 'senior', 'lead');
create type rsvp_status as enum ('going', 'maybe', 'not_going');

-- ── profiles ───────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username citext not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_key text,
  bio text check (char_length(bio) <= 300),
  tech_stack text[] not null default '{}',
  is_global_admin boolean not null default false,
  -- Privacidad: si es false no se expone online/última vez a otros.
  show_presence boolean not null default true,
  -- Preferencia de preview en notificaciones push (lado receptor).
  push_preview boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector
);

create index profiles_search_idx on public.profiles using gin (search);
create index profiles_username_trgm_idx on public.profiles using gin (username gin_trgm_ops);

-- ── conversations ──────────────────────────────────────────────
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  type conversation_type not null,
  title text check (char_length(title) <= 80),
  description text check (char_length(description) <= 500),
  avatar_key text,
  created_by uuid references public.profiles (id) on delete set null,
  -- Espacios temáticos / canales descubribles en el directorio.
  is_public boolean not null default false,
  -- Tag temático para el directorio de espacios (frontend, backend, ia…).
  topic text,
  -- Dedupe de DMs: 'uuid_menor:uuid_mayor'. Solo para type = 'dm'.
  dm_key text unique,
  -- Link de invitación interno (solo grupos/espacios).
  invite_code text unique default encode(gen_random_bytes(8), 'hex'),
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint dm_needs_key check (type <> 'dm' or dm_key is not null),
  constraint named_needs_title check (type = 'dm' or title is not null),
  search tsvector generated always as (
    to_tsvector('spanish'::regconfig, coalesce(title, '') || ' ' || coalesce(description, '') || ' ' || coalesce(topic, ''))
  ) stored
);

create index conversations_public_idx on public.conversations (is_public, type) where is_public;
create index conversations_search_idx on public.conversations using gin (search);

-- ── conversation_members ───────────────────────────────────────
create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role member_role not null default 'member',
  joined_at timestamptz not null default now(),
  -- Recibos: hasta cuándo entregó/leyó este miembro.
  last_delivered_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  unread_count integer not null default 0,
  -- Silenciar notificaciones ('infinity' = siempre).
  muted_until timestamptz,
  notif_level notif_level not null default 'all',
  -- Mute de moderación: no puede escribir hasta esta fecha.
  mod_muted_until timestamptz,
  primary key (conversation_id, user_id)
);

create index conversation_members_user_idx on public.conversation_members (user_id, conversation_id);

-- ── messages ───────────────────────────────────────────────────
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  type message_type not null default 'text',
  body text check (char_length(body) <= 8000),
  reply_to_id uuid references public.messages (id) on delete set null,
  forward_of_id uuid references public.messages (id) on delete set null,
  -- Menciones @usuario resueltas por el cliente (para notif_level = 'mentions').
  mentions uuid[] not null default '{}',
  -- Idempotencia de la cola offline: el cliente genera este id.
  client_id uuid unique,
  edited_at timestamptz,
  -- Soft delete ("eliminar para todos"). El body se vacía vía RPC/trigger.
  deleted_at timestamptz,
  deleted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  search tsvector generated always as (to_tsvector('spanish'::regconfig, coalesce(body, ''))) stored
);

-- Paginación por cursor: (conversation_id, created_at DESC, id DESC).
create index messages_conv_created_idx on public.messages (conversation_id, created_at desc, id desc);
create index messages_search_idx on public.messages using gin (search);
create index messages_reply_idx on public.messages (reply_to_id) where reply_to_id is not null;

-- ── message_reactions ──────────────────────────────────────────
create table public.message_reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji text not null check (char_length(emoji) <= 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

-- ── attachments ────────────────────────────────────────────────
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  -- media/{conversation_id}/{message_id}/{uuid}.{ext}
  storage_key text not null unique,
  mime text not null,
  bytes bigint not null check (bytes > 0),
  width integer,
  height integer,
  duration_ms integer,
  original_name text,
  -- Waveform de notas de voz: niveles 0-100 muestreados por el cliente.
  waveform smallint[],
  created_at timestamptz not null default now()
);

create index attachments_message_idx on public.attachments (message_id);

-- ── jobs (bolsa de trabajo) ────────────────────────────────────
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  posted_by uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  company text not null,
  description text not null check (char_length(description) <= 5000),
  seniority job_seniority not null,
  stack text[] not null default '{}',
  modality job_modality not null,
  location text,
  salary_range text,
  apply_url text,
  apply_email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  search tsvector
);

create index jobs_active_idx on public.jobs (is_active, created_at desc);
create index jobs_search_idx on public.jobs using gin (search);

-- ── events (arquitectura preparada, sin UI en el MVP) ──────────
create table public.events (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  description text,
  location text,
  is_online boolean not null default false,
  starts_at timestamptz not null,
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.event_rsvps (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status rsvp_status not null,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- ── reports (cola de moderación) ───────────────────────────────
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  target_user_id uuid references public.profiles (id) on delete cascade,
  message_id uuid references public.messages (id) on delete set null,
  conversation_id uuid references public.conversations (id) on delete set null,
  reason text not null check (char_length(reason) between 3 and 1000),
  status report_status not null default 'open',
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint report_has_target check (target_user_id is not null or message_id is not null)
);

create index reports_status_idx on public.reports (status, created_at desc);

-- ── blocked_users ──────────────────────────────────────────────
create table public.blocked_users (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint no_self_block check (blocker_id <> blocked_id)
);

create index blocked_users_blocked_idx on public.blocked_users (blocked_id);

-- ── push_tokens ────────────────────────────────────────────────
create table public.push_tokens (
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null,
  platform text not null check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

-- ── Realtime ───────────────────────────────────────────────────
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.message_reactions;
alter publication supabase_realtime add table public.conversations;
alter publication supabase_realtime add table public.conversation_members;
