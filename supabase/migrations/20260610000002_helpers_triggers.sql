-- ════════════════════════════════════════════════════════════════
-- Helpers (security definer, usados por RLS) + triggers
-- ════════════════════════════════════════════════════════════════

-- Evitan recursión de RLS y centralizan reglas de acceso.

create or replace function public.is_member(p_conversation uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from conversation_members
    where conversation_id = p_conversation and user_id = p_user
  );
$$;

create or replace function public.member_role_in(p_conversation uuid, p_user uuid)
returns member_role
language sql stable security definer set search_path = public
as $$
  select role from conversation_members
  where conversation_id = p_conversation and user_id = p_user;
$$;

create or replace function public.is_global_admin(p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select is_global_admin from profiles where id = p_user), false);
$$;

-- ¿Hay bloqueo en cualquier dirección entre dos usuarios?
create or replace function public.is_blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from blocked_users
    where (blocker_id = p_a and blocked_id = p_b)
       or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

-- ¿Puede p_user publicar en la conversación?
-- Reglas: ser miembro, no estar muteado por moderación, en canales solo
-- roles de publicación, y en DMs no haber bloqueo en ninguna dirección.
create or replace function public.can_post(p_conversation uuid, p_user uuid)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  v_type conversation_type;
  v_role member_role;
  v_mod_muted timestamptz;
begin
  select c.type into v_type from conversations c where c.id = p_conversation;
  if v_type is null then return false; end if;

  select m.role, m.mod_muted_until into v_role, v_mod_muted
  from conversation_members m
  where m.conversation_id = p_conversation and m.user_id = p_user;

  if v_role is null then return false; end if;
  if v_mod_muted is not null and v_mod_muted > now() then return false; end if;
  if v_type = 'channel' and v_role = 'member' then return false; end if;

  if v_type = 'dm' and exists (
    select 1
    from conversation_members m
    where m.conversation_id = p_conversation
      and m.user_id <> p_user
      and is_blocked_between(p_user, m.user_id)
  ) then
    return false;
  end if;

  return true;
end;
$$;

-- ¿Puede moderar? (mod del espacio, admin/owner del grupo o admin global)
create or replace function public.can_moderate(p_conversation uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select is_global_admin(p_user)
      or member_role_in(p_conversation, p_user) in ('owner', 'admin', 'moderator');
$$;

-- ── updated_at automático en profiles ─────────────────────────
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch_updated
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ── Al insertar un mensaje ─────────────────────────────────────
-- 1) actualizar last_message_at de la conversación,
-- 2) incrementar unread_count de los demás miembros,
-- 3) marcar al emisor como leído hasta su propio mensaje.
create or replace function public.handle_new_message()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  update conversations
     set last_message_at = new.created_at
   where id = new.conversation_id;

  update conversation_members
     set unread_count = unread_count + 1
   where conversation_id = new.conversation_id
     and user_id <> new.sender_id;

  update conversation_members
     set last_read_at = new.created_at,
         last_delivered_at = greatest(last_delivered_at, new.created_at),
         unread_count = 0
   where conversation_id = new.conversation_id
     and user_id = new.sender_id;

  return new;
end;
$$;

create trigger messages_after_insert
  after insert on public.messages
  for each row execute function public.handle_new_message();

-- ── Soft delete: vaciar contenido al marcar deleted_at ─────────
create or replace function public.scrub_deleted_message()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    new.body := null;
    new.mentions := '{}';
    delete from attachments where message_id = new.id;
    delete from message_reactions where message_id = new.id;
  end if;
  return new;
end;
$$;

create trigger messages_before_soft_delete
  before update on public.messages
  for each row execute function public.scrub_deleted_message();

-- ── Search vectors (trigger-based para evitar restricción IMMUTABLE) ──

create or replace function public.update_profile_search()
returns trigger language plpgsql as $$
begin
  new.search = to_tsvector('spanish',
    coalesce(new.username::text, '') || ' ' ||
    coalesce(new.display_name, '') || ' ' ||
    coalesce(new.bio, '') || ' ' ||
    coalesce(array_to_string(new.tech_stack, ' '), '')
  );
  return new;
end;
$$;

create trigger profiles_update_search
  before insert or update on public.profiles
  for each row execute function public.update_profile_search();

create or replace function public.update_job_search()
returns trigger language plpgsql as $$
begin
  new.search = to_tsvector('spanish',
    coalesce(new.title, '') || ' ' || coalesce(new.company, '') || ' ' ||
    coalesce(new.description, '') || ' ' ||
    coalesce(array_to_string(new.stack, ' '), '') || ' ' ||
    coalesce(new.location, '')
  );
  return new;
end;
$$;

create trigger jobs_update_search
  before insert or update on public.jobs
  for each row execute function public.update_job_search();
