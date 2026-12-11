-- Grupo "General" obligatorio (2026-12-11).
--
-- Invariantes:
--  * Siempre existe al menos un grupo obligatorio (is_mandatory): "General".
--  * Todo usuario es miembro de todos los grupos obligatorios: al registrarse
--    (insert en profiles) y cuando un grupo pasa a ser obligatorio.
--  * Nadie sale de un grupo obligatorio (ni por "Salir" ni por expulsión).
--    Sí puede silenciarlo / cambiar notif_level (eso es UPDATE, no DELETE).
--  * Un grupo obligatorio no se puede borrar (hay que desmarcarlo primero).

-- 1) Alta automática al registrarse: públicos sin aprobación + obligatorios.
create or replace function public.auto_join_public_groups_on_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.conversation_members (conversation_id, user_id, role)
  select id, new.id, 'member'
  from public.conversations
  where type in ('group', 'channel', 'topic_space')
    and (
      is_mandatory = true
      or (is_public = true and (requires_approval = false or requires_approval is null))
    )
  on conflict (conversation_id, user_id) do nothing;
  return new;
end;
$$;

-- 2) Alta de todos los usuarios cuando un grupo se vuelve público u obligatorio.
create or replace function public.auto_join_users_on_public_group()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.type in ('group', 'channel', 'topic_space')
     and (
       (new.is_mandatory = true
         and (TG_OP = 'INSERT' or old.is_mandatory is distinct from true))
       or (new.is_public = true
         and (new.requires_approval = false or new.requires_approval is null)
         and (TG_OP = 'INSERT' or old.is_public = false
              or (old.requires_approval = true and new.requires_approval = false)))
     ) then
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
  after insert or update of is_public, requires_approval, is_mandatory on public.conversations
  for each row execute function public.auto_join_users_on_public_group();

-- 3) No se puede salir (ni ser expulsado) de un grupo obligatorio.
--    Los borrados en cascada (se borra el usuario o la conversación) pasan:
--    en ese punto la fila padre ya no existe.
create or replace function public.prevent_leave_mandatory_group()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.conversations c
             where c.id = old.conversation_id and c.is_mandatory)
     and exists (select 1 from public.profiles p where p.id = old.user_id) then
    raise exception 'No podés salir de este grupo: es obligatorio para toda la comunidad.'
      using errcode = 'P0001';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_prevent_leave_mandatory_group on public.conversation_members;
create trigger trg_prevent_leave_mandatory_group
  before delete on public.conversation_members
  for each row execute function public.prevent_leave_mandatory_group();

-- 4) Un grupo obligatorio no se puede borrar.
create or replace function public.prevent_delete_mandatory_group()
returns trigger
language plpgsql
as $$
begin
  if old.is_mandatory then
    raise exception 'No se puede borrar un grupo obligatorio. Desmarcalo primero.'
      using errcode = 'P0001';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_prevent_delete_mandatory_group on public.conversations;
create trigger trg_prevent_delete_mandatory_group
  before delete on public.conversations
  for each row execute function public.prevent_delete_mandatory_group();

-- 5) Asegurar que exista "General" como obligatorio: si ya hay un grupo con
--    ese nombre se marca (el más viejo); si no, se crea.
do $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.conversations where is_mandatory and type = 'group') then
    select id into v_id
    from public.conversations
    where type = 'group' and title = 'General'
    order by created_at
    limit 1;

    if v_id is not null then
      update public.conversations set is_mandatory = true where id = v_id;
    else
      insert into public.conversations (type, title, description, is_public, is_mandatory)
      values ('group', 'General', 'El grupo de toda la comunidad.', false, true);
    end if;
  end if;
end;
$$;

-- 6) Backfill: todos los usuarios actuales en todos los grupos obligatorios.
insert into public.conversation_members (conversation_id, user_id, role)
select c.id, p.id, 'member'
from public.conversations c
cross join public.profiles p
where c.is_mandatory and c.type in ('group', 'channel', 'topic_space')
on conflict (conversation_id, user_id) do nothing;
