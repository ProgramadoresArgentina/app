-- Vista pública de un post compartido (2026-12-11).
-- La página https://programadoresargentina.com/app/post/{id} (repo website)
-- la llama con la anon key para armar la vista previa y los tags OG.
-- Devuelve solo lo necesario: nada de ids de usuario ni claves de media.

create or replace function public.wall_post_share(p_id uuid)
returns table (
  id uuid,
  body text,
  created_at timestamptz,
  author_name text,
  author_username text,
  has_image boolean,
  likes_count bigint,
  comments_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    left(p.body, 500),
    p.created_at,
    a.display_name,
    a.username,
    p.image_key is not null,
    (select count(*) from wall_likes l where l.post_id = p.id),
    (select count(*) from wall_comments c where c.post_id = p.id)
  from wall_posts p
  left join profiles a on a.id = p.author_id
  where p.id = p_id;
$$;

revoke all on function public.wall_post_share(uuid) from public;
grant execute on function public.wall_post_share(uuid) to anon, authenticated;

select pg_notify('pgrst', 'reload schema');
