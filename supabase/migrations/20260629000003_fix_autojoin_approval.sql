-- Actualizar triggers de auto-join para respetar requires_approval
-- Grupos públicos con requires_approval=true NO se unen automáticamente

create or replace function public.auto_join_public_groups_on_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.conversation_members (conversation_id, user_id, role)
  select id, new.id, 'member'
  from public.conversations
  where is_public = true
    and (requires_approval = false or requires_approval is null)
    and type in ('group', 'channel', 'topic_space')
  on conflict (conversation_id, user_id) do nothing;
  return new;
end;
$$;

create or replace function public.auto_join_users_on_public_group()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_public = true
     and (new.requires_approval = false or new.requires_approval is null)
     and new.type in ('group', 'channel', 'topic_space')
     and (TG_OP = 'INSERT' or old.is_public = false or (old.requires_approval = true and new.requires_approval = false)) then
    insert into public.conversation_members (conversation_id, user_id, role)
    select new.id, id, 'member'
    from public.profiles
    on conflict (conversation_id, user_id) do nothing;
  end if;
  return new;
end;
$$;
