-- ════════════════════════════════════════════════════════════════
-- Auto-join a grupos públicos
-- • Nuevo usuario → se une a todos los grupos/canales públicos existentes
-- • Nuevo grupo público → todos los usuarios existentes se unen
-- ════════════════════════════════════════════════════════════════

-- Trigger 1: nuevo perfil → unirse a todos los grupos públicos actuales
create or replace function public.auto_join_public_groups_on_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.conversation_members (conversation_id, user_id, role)
  select id, new.id, 'member'
  from public.conversations
  where is_public = true
    and type in ('group', 'channel', 'topic_space')
  on conflict (conversation_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_auto_join_public_groups_on_user on public.profiles;
create trigger trg_auto_join_public_groups_on_user
  after insert on public.profiles
  for each row execute function public.auto_join_public_groups_on_user();

-- Trigger 2: grupo se vuelve público → todos los usuarios actuales se unen
create or replace function public.auto_join_users_on_public_group()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.is_public = true and new.type in ('group', 'channel', 'topic_space')
     and (TG_OP = 'INSERT' or old.is_public = false) then
    insert into public.conversation_members (conversation_id, user_id, role)
    select new.id, id, 'member'
    from public.profiles
    on conflict (conversation_id, user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_auto_join_users_on_public_group on public.conversations;
create trigger trg_auto_join_users_on_public_group
  after insert or update of is_public on public.conversations
  for each row execute function public.auto_join_users_on_public_group();

-- Backfill: unir usuarios existentes a grupos públicos existentes
insert into public.conversation_members (conversation_id, user_id, role)
select c.id, p.id, 'member'
from public.conversations c
cross join public.profiles p
where c.is_public = true
  and c.type in ('group', 'channel', 'topic_space')
on conflict (conversation_id, user_id) do nothing;
