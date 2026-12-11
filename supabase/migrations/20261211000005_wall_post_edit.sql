-- Editar posts propios del Muro (2026-12-11).
alter table public.wall_posts add column if not exists edited_at timestamptz;

drop policy if exists wall_posts_update on public.wall_posts;
create policy wall_posts_update on public.wall_posts
  for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

-- Solo se puede cambiar el texto; edited_at lo marca el trigger.
revoke update on public.wall_posts from authenticated;
grant update (body) on public.wall_posts to authenticated;

create or replace function public.wall_posts_mark_edited()
returns trigger language plpgsql as $$
begin
  if new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  return new;
end $$;

drop trigger if exists wall_posts_mark_edited on public.wall_posts;
create trigger wall_posts_mark_edited before update on public.wall_posts
  for each row execute function public.wall_posts_mark_edited();

select pg_notify('pgrst', 'reload schema');
