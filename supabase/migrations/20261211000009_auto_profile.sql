-- Sin onboarding (2026-12-11): el perfil se crea solo al registrarse con
-- Google. Nombre = nombre de Google (o la parte local del email); usuario =
-- derivado del email, único; avatar = preset al azar (trigger existente).

create or replace function public.create_profile_for(p_user uuid)
returns public.profiles language plpgsql security definer set search_path = public, auth as $$
declare
  u auth.users;
  base text;
  candidate text;
  nm text;
  result public.profiles;
  i int := 0;
begin
  select * into result from profiles where id = p_user;
  if found then return result; end if;

  select * into u from auth.users where id = p_user;
  if not found then raise exception 'Usuario inexistente'; end if;

  nm := coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(u.email, ''), '@', 1),
    'Nuevo miembro'
  );
  nm := left(nm, 60);
  if nm = '' then nm := 'Nuevo miembro'; end if;

  base := lower(regexp_replace(split_part(coalesce(u.email, ''), '@', 1), '[^a-z0-9_]', '', 'gi'));
  if length(base) < 3 then base := 'dev' || base; end if;
  base := left(base, 18);
  candidate := base;
  while exists (select 1 from profiles where username = candidate) loop
    i := i + 1;
    candidate := base || lpad((floor(random() * 10000))::int::text, 4, '0');
    exit when i > 20;
  end loop;

  insert into profiles (id, username, display_name)
  values (p_user, candidate, nm)
  on conflict (id) do nothing;

  select * into result from profiles where id = p_user;
  return result;
end $$;

-- Para la app: crea (si falta) y devuelve el perfil propio.
create or replace function public.ensure_my_profile()
returns public.profiles language sql security definer set search_path = public as $$
  select public.create_profile_for(auth.uid());
$$;
revoke all on function public.ensure_my_profile() from public;
grant execute on function public.ensure_my_profile() to authenticated;
revoke all on function public.create_profile_for(uuid) from public, anon, authenticated;

-- Al registrarse.
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.create_profile_for(new.id);
  return new;
exception when others then
  -- Nunca bloquear el alta en auth: la app lo reintenta con ensure_my_profile().
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

select pg_notify('pgrst', 'reload schema');
