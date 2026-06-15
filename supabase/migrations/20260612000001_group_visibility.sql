-- ════════════════════════════════════════════════════════════════
-- Grupos públicos/privados
-- • create_group acepta p_is_public (default false = privado)
-- • RLS ampliada: grupos públicos visibles en búsqueda igual que
--   topic_space/channel
-- ════════════════════════════════════════════════════════════════

-- ── create_group con visibilidad ──────────────────────────────────
create or replace function public.create_group(
  p_title       text,
  p_description text    default null,
  p_member_ids  uuid[]  default '{}',
  p_is_public   boolean default false
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_me     uuid := auth.uid();
  v_id     uuid;
  v_member uuid;
begin
  if v_me is null then raise exception 'No autenticado'; end if;
  if p_title is null or char_length(trim(p_title)) < 1 then
    raise exception 'El grupo necesita un nombre';
  end if;

  insert into conversations (type, title, description, is_public, created_by)
  values ('group', trim(p_title), p_description, p_is_public, v_me)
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
  values (v_id, v_me, 'system',
    case when p_is_public then 'Grupo público creado' else 'Grupo creado' end);

  return v_id;
end;
$$;

-- ── RLS: grupos públicos visibles en búsqueda ─────────────────────
drop policy if exists conversations_select on public.conversations;
create policy conversations_select on public.conversations
  for select to authenticated
  using (
    public.is_member(id, auth.uid())
    or (is_public and type in ('topic_space', 'channel', 'group'))
  );

drop policy if exists members_select on public.conversation_members;
create policy members_select on public.conversation_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_member(conversation_id, auth.uid())
    or exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and c.is_public
        and c.type in ('topic_space', 'channel', 'group')
    )
  );
