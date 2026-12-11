-- Menciones con @usuario en posts y comentarios del Muro (2026-12-11).
-- Al publicar/editar, cada @usuario nuevo recibe una notificación in-app
-- ("X te mencionó en un post") + push. No se notifica a uno mismo ni si hay
-- bloqueo en cualquier dirección.

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('event_reminder', 'job_match', 'job_broadcast', 'post', 'mention'));

-- Usernames mencionados en un texto (sin @, en minúscula, sin repetir).
create or replace function public.extract_mentions(p_text text)
returns text[] language sql immutable as $$
  select coalesce(array_agg(distinct lower(m[1])), '{}')
  from regexp_matches(coalesce(p_text, ''), '(?:^|[^A-Za-z0-9_.])@([A-Za-z0-9_.]{2,30})', 'g') as m;
$$;

create or replace function public.notify_wall_mentions(
  p_author uuid, p_post uuid, p_new text, p_old text, p_where text
) returns void language plpgsql security definer set search_path = public as $$
declare
  author_name text;
  excerpt text := left(regexp_replace(coalesce(p_new, ''), '\s+', ' ', 'g'), 140);
  batch jsonb;
begin
  select display_name into author_name from profiles where id = p_author;

  create temp table if not exists _mentioned (user_id uuid) on commit drop;
  delete from _mentioned where true; -- pg_safeupdate exige WHERE
  insert into _mentioned
  select p.id from profiles p
  where lower(p.username) = any (extract_mentions(p_new))
    and not (lower(p.username) = any (extract_mentions(p_old)))
    and p.id <> p_author
    and not exists (
      select 1 from blocked_users b
      where (b.blocker_id = p.id and b.blocked_id = p_author)
         or (b.blocker_id = p_author and b.blocked_id = p.id)
    );

  insert into notifications (user_id, type, title, body, url)
  select m.user_id, 'mention', coalesce(author_name, 'Alguien') || ' te mencionó en ' || p_where, excerpt, '/wall/' || p_post
  from _mentioned m;

  select jsonb_agg(jsonb_build_object(
    'to', pt.token,
    'sound', 'default',
    'title', coalesce(author_name, 'Alguien') || ' te mencionó en ' || p_where,
    'body', excerpt,
    'data', jsonb_build_object('url', 'paapp://wall/' || p_post)
  )) into batch
  from _mentioned m join push_tokens pt on pt.user_id = m.user_id;

  if batch is not null then
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := batch
    );
  end if;
end $$;

create or replace function public.wall_posts_mentions_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform notify_wall_mentions(new.author_id, new.id, new.body,
    case when tg_op = 'UPDATE' then old.body else null end, 'un post');
  return null;
end $$;

drop trigger if exists wall_posts_mentions on public.wall_posts;
create trigger wall_posts_mentions after insert or update of body on public.wall_posts
  for each row execute function public.wall_posts_mentions_trg();

create or replace function public.wall_comments_mentions_trg()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform notify_wall_mentions(new.author_id, new.post_id, new.body, null, 'un comentario');
  return null;
end $$;

drop trigger if exists wall_comments_mentions on public.wall_comments;
create trigger wall_comments_mentions after insert on public.wall_comments
  for each row execute function public.wall_comments_mentions_trg();

-- Sugerencias para el autocompletado de @: excluye bloqueos en ambos sentidos.
create or replace function public.mention_candidates(p_query text)
returns table (id uuid, username text, display_name text, avatar_key text)
language sql stable security definer set search_path = public as $$
  select p.id, p.username, p.display_name, p.avatar_key
  from profiles p
  where p.id <> auth.uid()
    and p.username is not null
    and (p.username ilike p_query || '%' or p.display_name ilike '%' || p_query || '%')
    and not exists (
      select 1 from blocked_users b
      where (b.blocker_id = p.id and b.blocked_id = auth.uid())
         or (b.blocker_id = auth.uid() and b.blocked_id = p.id)
    )
  order by (p.username ilike p_query || '%') desc, p.display_name
  limit 8;
$$;
revoke all on function public.mention_candidates(text) from public;
grant execute on function public.mention_candidates(text) to authenticated;

select pg_notify('pgrst', 'reload schema');
