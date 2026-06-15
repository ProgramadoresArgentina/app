-- ════════════════════════════════════════════════════════════════
-- RPCs — lógica de negocio con security definer
-- ════════════════════════════════════════════════════════════════

-- ── create_dm: crea (o devuelve) el DM con otro usuario ────────
create or replace function public.create_dm(p_other_user uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_key text;
  v_id uuid;
begin
  if v_me is null then raise exception 'No autenticado'; end if;
  if p_other_user = v_me then raise exception 'No podés iniciar un DM con vos mismo'; end if;
  if not exists (select 1 from profiles where id = p_other_user) then
    raise exception 'Usuario inexistente';
  end if;
  if is_blocked_between(v_me, p_other_user) then
    raise exception 'No podés iniciar una conversación con este usuario';
  end if;

  v_key := least(v_me::text, p_other_user::text) || ':' || greatest(v_me::text, p_other_user::text);

  select id into v_id from conversations where dm_key = v_key;
  if v_id is not null then return v_id; end if;

  insert into conversations (type, created_by, dm_key, invite_code)
  values ('dm', v_me, v_key, null)
  returning id into v_id;

  insert into conversation_members (conversation_id, user_id, role)
  values (v_id, v_me, 'member'), (v_id, p_other_user, 'member');

  return v_id;
end;
$$;

-- ── create_group ───────────────────────────────────────────────
create or replace function public.create_group(
  p_title text,
  p_description text default null,
  p_member_ids uuid[] default '{}'
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_member uuid;
begin
  if v_me is null then raise exception 'No autenticado'; end if;
  if p_title is null or char_length(trim(p_title)) < 1 then
    raise exception 'El grupo necesita un nombre';
  end if;

  insert into conversations (type, title, description, created_by)
  values ('group', trim(p_title), p_description, v_me)
  returning id into v_id;

  insert into conversation_members (conversation_id, user_id, role)
  values (v_id, v_me, 'owner');

  foreach v_member in array p_member_ids loop
    if v_member <> v_me
       and exists (select 1 from profiles where id = v_member)
       and not is_blocked_between(v_me, v_member) then
      insert into conversation_members (conversation_id, user_id, role)
      values (v_id, v_member, 'member')
      on conflict do nothing;
    end if;
  end loop;

  insert into messages (conversation_id, sender_id, type, body)
  values (v_id, v_me, 'system', 'Grupo creado');

  return v_id;
end;
$$;

-- ── create_space: espacios temáticos (solo admins globales) ────
create or replace function public.create_space(
  p_title text,
  p_description text,
  p_topic text
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if not is_global_admin(v_me) then
    raise exception 'Solo los administradores pueden crear espacios';
  end if;

  insert into conversations (type, title, description, topic, is_public, created_by)
  values ('topic_space', trim(p_title), p_description, lower(trim(p_topic)), true, v_me)
  returning id into v_id;

  insert into conversation_members (conversation_id, user_id, role)
  values (v_id, v_me, 'owner');

  return v_id;
end;
$$;

-- ── join_space: unirse a un espacio público con un tap ─────────
create or replace function public.join_space(p_conversation_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if not exists (
    select 1 from conversations
    where id = p_conversation_id and is_public and type in ('topic_space', 'channel')
  ) then
    raise exception 'Este espacio no existe o no es público';
  end if;

  insert into conversation_members (conversation_id, user_id, role)
  values (p_conversation_id, v_me, 'member')
  on conflict do nothing;
end;
$$;

-- ── join_via_invite: link de invitación interno ────────────────
create or replace function public.join_via_invite(p_code text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  select id into v_id from conversations
  where invite_code = p_code and type in ('group', 'topic_space', 'channel');

  if v_id is null then raise exception 'Invitación inválida o vencida'; end if;

  insert into conversation_members (conversation_id, user_id, role)
  values (v_id, v_me, 'member')
  on conflict do nothing;

  return v_id;
end;
$$;

-- ── rotate_invite_code ─────────────────────────────────────────
create or replace function public.rotate_invite_code(p_conversation_id uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  v_code text;
begin
  if member_role_in(p_conversation_id, auth.uid()) not in ('owner', 'admin') then
    raise exception 'Solo admins pueden regenerar el link';
  end if;
  v_code := encode(gen_random_bytes(8), 'hex');
  update conversations set invite_code = v_code where id = p_conversation_id;
  return v_code;
end;
$$;

-- ── add_members: agregar miembros a un grupo ───────────────────
create or replace function public.add_members(p_conversation_id uuid, p_member_ids uuid[])
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_member uuid;
begin
  if member_role_in(p_conversation_id, v_me) not in ('owner', 'admin') then
    raise exception 'Solo admins pueden agregar miembros';
  end if;

  foreach v_member in array p_member_ids loop
    if exists (select 1 from profiles where id = v_member)
       and not is_blocked_between(v_me, v_member) then
      insert into conversation_members (conversation_id, user_id, role)
      values (p_conversation_id, v_member, 'member')
      on conflict do nothing;
    end if;
  end loop;
end;
$$;

-- ── set_member_role ────────────────────────────────────────────
create or replace function public.set_member_role(
  p_conversation_id uuid, p_user_id uuid, p_role member_role
) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_my_role member_role := member_role_in(p_conversation_id, auth.uid());
begin
  if not (v_my_role in ('owner', 'admin') or is_global_admin(auth.uid())) then
    raise exception 'No tenés permisos para cambiar roles';
  end if;
  if p_role = 'owner' then raise exception 'No se puede transferir owner por esta vía'; end if;
  if member_role_in(p_conversation_id, p_user_id) = 'owner' then
    raise exception 'No se puede cambiar el rol del owner';
  end if;

  update conversation_members set role = p_role
  where conversation_id = p_conversation_id and user_id = p_user_id;
end;
$$;

-- ── mark_delivered / mark_read: recibos ────────────────────────
create or replace function public.mark_delivered(p_conversation_id uuid)
returns void
language sql security definer set search_path = public
as $$
  update conversation_members
     set last_delivered_at = now()
   where conversation_id = p_conversation_id and user_id = auth.uid();
$$;

create or replace function public.mark_read(p_conversation_id uuid)
returns void
language sql security definer set search_path = public
as $$
  update conversation_members
     set last_read_at = now(),
         last_delivered_at = now(),
         unread_count = 0
   where conversation_id = p_conversation_id and user_id = auth.uid();
$$;

-- ── Moderación ─────────────────────────────────────────────────
create or replace function public.mod_delete_message(p_message_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_conv uuid;
begin
  select conversation_id into v_conv from messages where id = p_message_id;
  if v_conv is null then raise exception 'Mensaje inexistente'; end if;
  if not can_moderate(v_conv, auth.uid()) then
    raise exception 'No tenés permisos de moderación';
  end if;

  update messages
     set deleted_at = now(), deleted_by = auth.uid()
   where id = p_message_id and deleted_at is null;
end;
$$;

create or replace function public.mod_mute_member(
  p_conversation_id uuid, p_user_id uuid, p_until timestamptz
) returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not can_moderate(p_conversation_id, auth.uid()) then
    raise exception 'No tenés permisos de moderación';
  end if;
  if member_role_in(p_conversation_id, p_user_id) in ('owner', 'admin') then
    raise exception 'No podés mutear a un admin';
  end if;

  update conversation_members set mod_muted_until = p_until
  where conversation_id = p_conversation_id and user_id = p_user_id;
end;
$$;

create or replace function public.mod_kick_member(p_conversation_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not can_moderate(p_conversation_id, auth.uid()) then
    raise exception 'No tenés permisos de moderación';
  end if;
  if member_role_in(p_conversation_id, p_user_id) = 'owner' then
    raise exception 'No podés expulsar al owner';
  end if;

  delete from conversation_members
  where conversation_id = p_conversation_id and user_id = p_user_id;
end;
$$;

-- ── Búsqueda global de mensajes (FTS español) ──────────────────
-- Solo busca en conversaciones donde el usuario es miembro.
create or replace function public.search_messages(p_query text, p_limit int default 30)
returns table (
  message_id uuid,
  conversation_id uuid,
  conversation_title text,
  conversation_type conversation_type,
  sender_id uuid,
  sender_name text,
  body text,
  created_at timestamptz,
  rank real
)
language sql stable security definer set search_path = public
as $$
  select
    m.id,
    m.conversation_id,
    c.title,
    c.type,
    m.sender_id,
    p.display_name,
    m.body,
    m.created_at,
    ts_rank(m.search, websearch_to_tsquery('spanish', p_query)) as rank
  from messages m
  join conversations c on c.id = m.conversation_id
  join profiles p on p.id = m.sender_id
  where m.deleted_at is null
    and m.search @@ websearch_to_tsquery('spanish', p_query)
    and is_member(m.conversation_id, auth.uid())
  order by rank desc, m.created_at desc
  limit least(p_limit, 50);
$$;

-- ── Recibos agregados de una conversación ──────────────────────
-- Para doble check: mínimo delivered/read entre los demás miembros.
create or replace function public.get_receipts(p_conversation_id uuid)
returns table (delivered_until timestamptz, read_until timestamptz)
language sql stable security definer set search_path = public
as $$
  select min(last_delivered_at), min(last_read_at)
  from conversation_members
  where conversation_id = p_conversation_id and user_id <> auth.uid()
    and is_member(p_conversation_id, auth.uid());
$$;
