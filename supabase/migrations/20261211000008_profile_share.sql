-- Vista pública de un perfil compartido (2026-12-11), para
-- https://programadoresargentina.com/app/user/{id}. Solo datos públicos.
create or replace function public.profile_share(p_id uuid)
returns table (
  id uuid, display_name text, username text, bio text, role text,
  province text, posts bigint, followers bigint, following bigint
)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.username, left(p.bio, 300), p.tech_stack[1], p.province,
    (select count(*) from wall_posts w where w.author_id = p.id),
    (select count(*) from follows f where f.followee_id = p.id),
    (select count(*) from follows f where f.follower_id = p.id)
  from profiles p where p.id = p_id;
$$;
revoke all on function public.profile_share(uuid) from public;
grant execute on function public.profile_share(uuid) to anon, authenticated;
select pg_notify('pgrst', 'reload schema');
